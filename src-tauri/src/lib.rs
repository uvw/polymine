//! Polymine desktop shell: owns the current game, settings, and history, and
//! exposes them to the web UI as Tauri commands and to `polymine-cli` over a
//! local socket.

mod accent;
mod app;
mod commands;
mod edge_fit;
mod environment;
mod error;
mod fatal;
mod files;
mod foreground;
mod guard;
mod history;
mod import;
mod links;
mod remote;
mod saves;
mod session;
mod settings;
mod sleep;
mod taskbar_icon;
mod theme_catalog;
mod themes;
#[cfg(target_os = "macos")]
mod traffic_lights;
mod updates;
mod window_state;

use std::panic::AssertUnwindSafe;
use std::sync::Arc;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

/// How often an unfinished game is saved while it changes.
const AUTOSAVE_INTERVAL: Duration = Duration::from_secs(5);

use polymine_ipc::instance::{self, INSTANCE_ENV};
use polymine_ipc::{InstanceName, Registration, Registry, Request, Response, package, transport};
use tauri::{Emitter, Manager};
use tauri_plugin_log::{RotationStrategy, Target, TargetKind};

/// When the log rotates, and how many old logs it keeps beside the current one.
const LOG_FILE_BYTES: u128 = 1_000_000;
const LOG_FILES_KEPT: usize = 5;

/// The instance a debug build plays as when nothing names one, so `npm run app`
/// never writes the player's own settings and history.
const DEV_INSTANCE: &str = "dev";

/// The instance from `--instance <name>` or `POLYMINE_INSTANCE`. When neither is
/// set, a release build is the default instance and a debug build is
/// [`DEV_INSTANCE`]. An invalid name ends the process with a message.
fn startup_instance() -> InstanceName {
    let args: Vec<String> = std::env::args().collect();
    let from_args = args
        .iter()
        .position(|a| a == "--instance")
        .and_then(|i| args.get(i + 1).cloned());
    let value = from_args
        .or_else(|| std::env::var(INSTANCE_ENV).ok())
        .or_else(|| cfg!(debug_assertions).then(|| DEV_INSTANCE.to_owned()));
    InstanceName::from_option(value.as_deref()).unwrap_or_else(|e| fatal::exit(&e.to_string(), 2))
}

/// Starts the app. Blocks until the last window closes.
pub fn run() {
    log_panics();
    let instance = startup_instance();
    // A data folder of its own, for tests or a portable copy, takes the logs
    // too and keeps the window position out of the platform's folders.
    let own_data = instance::data_dir_override();
    let player_profile = instance.is_default() && own_data.is_none();
    let packaged = package::current().is_some();
    let mut context = tauri::generate_context!();
    if packaged {
        instance::STORE_APP_ID.clone_into(&mut context.config_mut().identifier);
    }
    let own_folder = own_data.is_some() || packaged;
    let updates = updates::updates_itself(updates::RunningCopy::new(&instance, own_folder));
    let mut builder = tauri::Builder::default();
    if player_profile {
        // Must come first so a second launch hands off before anything else
        // starts. The lock is one per user, so named instances and copies
        // with their own data folder skip it and run beside this one; a second
        // launch of those finds its own pipe answering and exits.
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }));
    }
    let webview_dir = webview_dir(&instance, own_data.as_deref(), packaged);
    let (app_config, app_data) = instance::app_dirs();
    let (config_dir, data_dir) = instance::instance_dirs(&instance, app_config, app_data);
    // Named instances are for tests and must not move the player's window.
    let window_dir = config_dir.clone().filter(|_| player_profile);
    builder = builder.plugin(log_plugin(&instance, own_folder));
    if updates {
        builder = builder.plugin(tauri_plugin_updater::Builder::new().build());
    }
    let specta = specta_builder();
    let placement = window_dir
        .clone()
        .map(|dir| Arc::new(window_state::Tracker::new(dir)));
    let app = builder
        .manage(Placement(placement.clone()))
        .on_window_event({
            let placement = placement.clone();
            move |window, event| {
                let Some(placement) = placement.as_deref().filter(|_| window.label() == "main")
                else {
                    return;
                };
                match event {
                    tauri::WindowEvent::Moved(_) | tauri::WindowEvent::Resized(_) => {
                        placement.update(window);
                    }
                    tauri::WindowEvent::CloseRequested { .. } => {
                        placement.update(window);
                        placement.save();
                    }
                    _ => {}
                }
            }
        })
        .setup({
            let instance = instance.clone();
            move |app| {
                let window = create_window(app, webview_dir)
                    .inspect_err(|e| log::error!("could not create the window: {e}"))
                    .ok();
                let material = window
                    .as_ref()
                    .is_some_and(|w| prepare_window(w, window_dir.as_deref()));
                let named = (!instance.is_default()).then(|| instance.to_string());
                app.manage(environment::Environment::current(material, named, updates));
                if packaged && player_profile {
                    import_installed_data(data_dir.as_deref());
                }
                app.manage(app::App::load(config_dir.as_deref(), data_dir.as_deref()));
                app.manage(themes::Themes::new(data_dir.as_deref()));
                app.manage(updates::Updates::new(updates, data_dir.as_deref()));
                let info = remote::InstanceInfo {
                    name: instance.clone(),
                    config_dir,
                    data_dir,
                };
                start_remote(app.handle(), info);
                start_autosave(app.handle().clone());
                Ok(())
            }
        })
        .invoke_handler(specta.invoke_handler())
        .build(context)
        .unwrap_or_else(|e| fatal::start_failed(&e));
    app.run(move |handle, event| {
        if let tauri::RunEvent::Exit = event {
            save_on_exit(handle);
            let _ = Registry::shared().remove_own(&instance, std::process::id());
        }
    });
}

/// Logs to stdout and to the instance's log file. With `own_folder` it goes
/// where [`instance::log_dir`] says, since Tauri knows only the installed
/// copy's log folder.
fn log_plugin(instance: &InstanceName, own_folder: bool) -> tauri::plugin::TauriPlugin<tauri::Wry> {
    let file_name = Some(instance::log_file_stem(instance));
    let log_target = match instance::log_dir().filter(|_| own_folder) {
        Some(path) => TargetKind::Folder { path, file_name },
        None => TargetKind::LogDir { file_name },
    };
    // The plugin's default deletes the whole log at 40 KB, panics included.
    tauri_plugin_log::Builder::new()
        .level(log::LevelFilter::Info)
        .max_file_size(LOG_FILE_BYTES)
        .rotation_strategy(RotationStrategy::KeepSome(LOG_FILES_KEPT))
        .targets([Target::new(TargetKind::Stdout), Target::new(log_target)])
        .build()
}

/// The commands the window calls. `tauri-specta` types them for the UI, and
/// [`export_bindings`] writes the TypeScript side.
fn specta_builder() -> tauri_specta::Builder<tauri::Wry> {
    tauri_specta::Builder::<tauri::Wry>::new()
        .commands(tauri_specta::collect_commands![
            commands::snapshot,
            commands::tiling_previews,
            commands::new_game,
            commands::primary,
            commands::secondary,
            commands::hint,
            commands::assist,
            commands::set_paused,
            commands::get_settings,
            commands::update_settings,
            commands::get_stats,
            commands::fit_board,
            commands::list_saves,
            commands::save_as,
            commands::load_save,
            commands::delete_save,
            environment::get_environment,
            environment::set_material,
            accent::get_accent,
            foreground::window_in_front,
            links::open_repository,
            links::open_translations_issue,
            taskbar_icon::set_dock_icon,
            taskbar_icon::set_taskbar_icon,
            themes::list_themes,
            themes::read_theme,
            themes::open_themes_folder,
            updates::check_for_update,
            updates::install_update,
            updates::open_release_notes,
        ])
        // No command's signature brings these in: two are sent as events,
        // the other is only built by the UI.
        .typ::<remote::ExternalChange>()
        .typ::<updates::UpdateProgress>()
        .typ::<polymine_core::Bounds>()
        .error_handling(tauri_specta::ErrorHandlingMode::Throw)
        // Every 64-bit value the UI sees is a millisecond time, a change count,
        // or a download's size in bytes, far below 2^53.
        .dangerously_cast_bigints_to_number()
}

/// Writes the TypeScript types and command wrappers to `path`. The
/// `bindings` test calls it on every `cargo test`.
#[doc(hidden)]
pub fn export_bindings(path: &std::path::Path) -> Result<(), Box<dyn std::error::Error>> {
    specta_builder().export(
        specta_typescript::Typescript::default()
            .header("// Generated by `cargo test` through tauri-specta. Do not edit.\n"),
        path,
    )?;
    let text = std::fs::read_to_string(path)?;
    std::fs::write(path, serialized_names(&text))?;
    Ok(())
}

/// Points each `X = X_Serialize | X_Deserialize` union at `X_Serialize`. A
/// `#[serde(default)]` field may be missing on the way in, which the
/// `_Deserialize` shape allows, but the shell always sends it. The UI reads
/// what the shell sends and passes the same values back, which every
/// `_Deserialize` parameter accepts.
fn serialized_names(bindings: &str) -> String {
    let mut out = String::with_capacity(bindings.len());
    for line in bindings.lines() {
        let union = line
            .strip_prefix("export type ")
            .and_then(|rest| rest.split_once(" = "))
            .filter(|(name, rhs)| *rhs == format!("{name}_Serialize | {name}_Deserialize;"));
        match union {
            Some((name, _)) => {
                out.push_str("export type ");
                out.push_str(name);
                out.push_str(" = ");
                out.push_str(name);
                out.push_str("_Serialize;");
            }
            None => out.push_str(line),
        }
        out.push('\n');
    }
    out
}

/// Readies the hidden main window and shows it: the macOS toolbar, the
/// material, and, for the player's own profile, the saved size and position.
/// Returns whether the material took.
fn prepare_window(window: &tauri::WebviewWindow, window_dir: Option<&std::path::Path>) -> bool {
    #[cfg(target_os = "macos")]
    traffic_lights::install(&window.as_ref().window());
    let material = environment::apply_material(window);
    edge_fit::watch(window);
    if let Some(dir) = window_dir {
        window_state::restore(&window.as_ref().window(), dir);
    }
    if let Err(e) = window.show() {
        log::error!("could not show the window: {e}");
    }
    material
}

/// Logs every panic with its place and a backtrace, then runs the previous
/// hook. Release builds on Windows have no console, so stderr alone loses it.
fn log_panics() {
    let previous = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        let place = info
            .location()
            .map_or_else(|| "an unknown place".to_owned(), ToString::to_string);
        let backtrace = std::backtrace::Backtrace::force_capture();
        log::error!(
            "panic at {place}: {}\n{backtrace}",
            panic_message(info.payload())
        );
        previous(info);
    }));
}

fn panic_message(payload: &(dyn std::any::Any + Send)) -> &str {
    payload
        .downcast_ref::<&str>()
        .copied()
        .or_else(|| payload.downcast_ref::<String>().map(String::as_str))
        .unwrap_or("no message")
}

/// The main window's placement, for the code that saves it on the way out.
struct Placement(Option<Arc<window_state::Tracker>>);

/// Saves the window's place and the game, as quitting does. An update that
/// ends the process itself calls this first.
pub(crate) fn save_on_exit(handle: &tauri::AppHandle) {
    if let Some(placement) = handle.try_state::<Placement>().and_then(|p| p.0.clone()) {
        placement.save();
    }
    save_game(handle);
}

fn save_game(handle: &tauri::AppHandle) {
    if let Err(e) = handle.state::<app::App>().save_game() {
        log::warn!("could not save the game: {e}");
    }
}

/// Saves the game every few seconds, only when moves happened in between,
/// and pauses it when the computer sleeps.
fn start_autosave(handle: tauri::AppHandle) {
    let spawned = std::thread::Builder::new()
        .name("polymine-autosave".into())
        .spawn(move || {
            let mut watch = sleep::SleepWatch::new(SystemTime::now(), Instant::now());
            let mut since_save = Duration::ZERO;
            loop {
                std::thread::sleep(sleep::TICK);
                // The panic hook logs a failed round; the next one tries again.
                let _ = std::panic::catch_unwind(AssertUnwindSafe(|| {
                    if let Some(at) = watch.tick(SystemTime::now(), Instant::now()) {
                        pause_for_sleep(&handle, at);
                    }
                    since_save += sleep::TICK;
                    if since_save >= AUTOSAVE_INTERVAL {
                        since_save = Duration::ZERO;
                        save_game(&handle);
                    }
                }));
            }
        });
    if let Err(e) = spawned {
        log::warn!("autosave is off: {e}");
    }
}

/// Pauses a game in play as of `at`, the last moment the computer was surely
/// awake, so the time asleep never counts. The window reloads to show it.
fn pause_for_sleep(handle: &tauri::AppHandle, at: Instant) {
    if !handle.state::<app::App>().pause_for_sleep(at) {
        return;
    }
    log::info!("the computer slept, so the game paused");
    if let Err(e) = handle.emit(remote::EXTERNAL_EVENT, remote::ExternalChange::Reload) {
        log::warn!("could not tell the window about the pause: {e}");
    }
    save_game(handle);
}

/// Brings an installed copy's files into the Microsoft Store edition's data
/// folder. A failed import costs the player nothing: the installed copy's files
/// stay, and the next start tries again.
fn import_installed_data(own: Option<&std::path::Path>) {
    let (Some(installed), Some(own)) = (instance::installed_data_dir(), own) else {
        return;
    };
    match import::run(&installed, own) {
        Ok(imported) => {
            if imported.copied > 0 {
                log::info!(
                    "imported {} files from {}",
                    imported.copied,
                    installed.display()
                );
            }
            for (item, e) in imported.missing {
                log::warn!(
                    "could not import {}, so the next start tries again: {e}",
                    item.display()
                );
            }
        }
        Err(e) => log::warn!(
            "could not finish the import from {}: {e}",
            installed.display()
        ),
    }
}

/// Where the window's webview keeps its data, or `None` for Tauri's default.
/// The Windows webview refuses to share one folder between instances started with
/// different browser options, and a portable or Microsoft Store copy keeps
/// everything in its own folders, so only the player's own installed instance
/// uses the default.
fn webview_dir(
    instance: &InstanceName,
    own_data: Option<&std::path::Path>,
    packaged: bool,
) -> Option<std::path::PathBuf> {
    let base = match own_data {
        Some(dir) => dir.join("webview"),
        None if instance.is_default() && !packaged => return None,
        None => instance::runtime_dir().join("webview"),
    };
    Some(base.join(instance.as_str()))
}

/// Builds the main window from its configuration, which sets `create` to false
/// so the webview's data folder can be chosen here.
fn create_window(
    app: &tauri::App,
    data_dir: Option<std::path::PathBuf>,
) -> tauri::Result<tauri::WebviewWindow> {
    let config = app
        .config()
        .app
        .windows
        .iter()
        .find(|w| w.label == "main")
        .cloned()
        .expect("the configuration defines the main window");
    let mut window = tauri::WebviewWindowBuilder::from_config(app.handle(), &config)?;
    if let Some(dir) = data_dir {
        window = window.data_directory(dir);
    }
    window.build()
}

/// Listens for `polymine-cli` and registers the instance. A named instance
/// that is already running ends this second copy.
fn start_remote(handle: &tauri::AppHandle, info: remote::InstanceInfo) {
    let name = info.name.clone();
    if matches!(
        transport::call(&name, &Request::Status, Duration::from_secs(2)),
        Response::Result(_)
    ) {
        log::error!("instance {name} is already running");
        handle.exit(1);
        return;
    }
    let address = transport::socket_address(&name);
    let emitter = handle.clone();
    let listening = transport::serve(&address, move |request| {
        let app = emitter.state::<app::App>();
        let (response, changes) = remote::handle(&app, &info, request);
        for change in changes {
            if let Err(e) = emitter.emit(remote::EXTERNAL_EVENT, change) {
                log::warn!("could not tell the window about a change: {e}");
            }
        }
        response
    });
    if let Err(e) = listening {
        log::error!("polymine-cli can't reach this instance: {e}");
        // A named instance exists to be driven from outside, so it stops
        // rather than run unreachable. The player's own instance plays on.
        if !name.is_default() {
            handle.exit(1);
        }
        return;
    }
    let started_ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as i64);
    let entry = Registration {
        name,
        pid: std::process::id(),
        version: env!("CARGO_PKG_VERSION").to_owned(),
        socket: address,
        started_ms,
    };
    // The exit handler removes the entry; a crash leaves it for
    // `polymine-cli instances` to prune.
    match Registry::shared().register(&entry) {
        Ok(guard) => std::mem::forget(guard),
        Err(e) => log::warn!("could not register the instance: {e}"),
    }
}

#[cfg(test)]
mod tests {
    use std::path::Path;

    use polymine_ipc::{InstanceName, instance};

    use super::{panic_message, serialized_names, webview_dir};

    #[test]
    fn only_the_players_installed_copy_uses_the_default_webview_folder() {
        let player = InstanceName::default_instance();
        let lab = InstanceName::new("lab").unwrap();
        let own = Path::new("own");
        let runtime = instance::runtime_dir().join("webview");
        assert_eq!(webview_dir(&player, None, false), None);
        assert_eq!(
            webview_dir(&player, None, true),
            Some(runtime.join("default"))
        );
        assert_eq!(webview_dir(&lab, None, false), Some(runtime.join("lab")));
        assert_eq!(
            webview_dir(&player, Some(own), false),
            Some(own.join("webview").join("default"))
        );
    }

    #[test]
    fn panic_messages_come_from_text_payloads() {
        let text = std::panic::catch_unwind(|| panic!("plain")).unwrap_err();
        assert_eq!(panic_message(text.as_ref()), "plain");
        let formatted = std::panic::catch_unwind(|| panic!("cell {}", 7)).unwrap_err();
        assert_eq!(panic_message(formatted.as_ref()), "cell 7");
        let other = std::panic::catch_unwind(|| std::panic::panic_any(7_u8)).unwrap_err();
        assert_eq!(panic_message(other.as_ref()), "no message");
    }

    #[test]
    fn points_phase_unions_at_the_serialized_shape() {
        let bindings = "export type Settings = Settings_Serialize | Settings_Deserialize;\n\
                        export type Level = \"a\";\n";
        assert_eq!(
            serialized_names(bindings),
            "export type Settings = Settings_Serialize;\nexport type Level = \"a\";\n"
        );
    }
}
