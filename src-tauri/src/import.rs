//! The Microsoft Store edition's first start: copies the player's files from an
//! installed Polymine, since the two editions keep their data apart.
//!
//! The installed copy's files are only read, and may be in use. The copy is
//! built in a folder beside the new one and renamed into place when it's
//! complete, so an import that was cut short starts over on the next launch.

use std::fs::{self, File};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::thread;
use std::time::Duration;

use polymine_ipc::history::HISTORY_FILE;
use polymine_ipc::themes::{MAX_THEME_BYTES, THEMES_DIR};

const STAGING_SUFFIX: &str = ".importing";
const SAVES_DIR: &str = "saves";
/// How often to try the final rename, and how long to wait in between. Antivirus
/// software can hold a file that was just written.
const RENAME_TRIES: u32 = 20;
const RENAME_WAIT: Duration = Duration::from_millis(100);

#[derive(Debug, PartialEq, Eq)]
pub enum Outcome {
    /// The new folder already holds data, so this isn't the first start.
    NotFirstStart,
    /// No installed copy left any files to import.
    NothingToImport,
    Imported {
        files: usize,
        /// Files that couldn't be read, relative to the installed copy's folder.
        skipped: Vec<PathBuf>,
    },
}

/// Copies the settings, history, game in play, named saves, and player themes
/// in `installed` to `own`, unless `own` already holds something.
pub fn on_first_start(installed: &Path, own: &Path) -> io::Result<Outcome> {
    // Succeeds only for an empty folder, which would block the rename below.
    match fs::remove_dir(own) {
        Ok(()) => {}
        Err(e) if e.kind() == io::ErrorKind::NotFound => {}
        Err(e) if e.kind() == io::ErrorKind::DirectoryNotEmpty => {
            return Ok(Outcome::NotFirstStart);
        }
        Err(e) => return Err(e),
    }
    let staging = staging_dir(own);
    remove_tree(&staging)?;
    let files = files_to_import(installed);
    if files.is_empty() {
        return Ok(Outcome::NothingToImport);
    }
    let outcome = copy_all(installed, &staging, files).and_then(|outcome| {
        rename_when_free(&staging, own)?;
        Ok(outcome)
    });
    if outcome.is_err() {
        let _ = remove_tree(&staging);
    }
    outcome
}

fn staging_dir(own: &Path) -> PathBuf {
    let mut name = own.as_os_str().to_owned();
    name.push(STAGING_SUFFIX);
    PathBuf::from(name)
}

fn remove_tree(dir: &Path) -> io::Result<()> {
    match fs::remove_dir_all(dir) {
        Err(e) if e.kind() != io::ErrorKind::NotFound => Err(e),
        _ => Ok(()),
    }
}

/// The files to copy, relative to `installed`. The window's place, the logs,
/// and named instances stay behind.
fn files_to_import(installed: &Path) -> Vec<PathBuf> {
    let mut files: Vec<PathBuf> = ["settings.json", HISTORY_FILE, "game.json"]
        .into_iter()
        .map(PathBuf::from)
        .filter(|file| installed.join(file).is_file())
        .collect();
    let saves = Path::new(SAVES_DIR);
    for name in names(&installed.join(saves), fs::FileType::is_file) {
        let file = saves.join(name);
        if file.extension().is_some_and(|x| x == "json") {
            files.push(file);
        }
    }
    let themes = Path::new(THEMES_DIR);
    for name in names(&installed.join(themes), fs::FileType::is_dir) {
        let theme = themes.join(name);
        for name in names(&installed.join(&theme), fs::FileType::is_file) {
            let file = theme.join(name);
            // A theme never holds a file this big, so it's something else.
            let fits =
                fs::metadata(installed.join(&file)).is_ok_and(|m| m.len() <= MAX_THEME_BYTES);
            if fits {
                files.push(file);
            }
        }
    }
    files
}

/// The names in `dir` whose type passes `keep`. A link is neither a file nor a
/// folder, so links are left out.
fn names(dir: &Path, keep: fn(&fs::FileType) -> bool) -> Vec<PathBuf> {
    let Ok(entries) = fs::read_dir(dir) else {
        return Vec::new();
    };
    entries
        .flatten()
        .filter(|entry| entry.file_type().is_ok_and(|kind| keep(&kind)))
        .map(|entry| PathBuf::from(entry.file_name()))
        .collect()
}

/// Copies `files` into `staging`. A file that can't be read is skipped, so one
/// bad theme doesn't cost the player their history. A failed write ends it.
fn copy_all(installed: &Path, staging: &Path, files: Vec<PathBuf>) -> io::Result<Outcome> {
    fs::create_dir_all(staging)?;
    let mut copied = 0;
    let mut skipped = Vec::new();
    for file in files {
        let source = installed.join(&file);
        let Ok(contents) = fs::read(&source) else {
            skipped.push(file);
            continue;
        };
        let target = staging.join(&file);
        if let Some(dir) = target.parent() {
            fs::create_dir_all(dir)?;
        }
        let mut out = File::create(&target)?;
        out.write_all(&contents)?;
        // The Saves dialog sorts by this time.
        if let Ok(time) = fs::metadata(&source).and_then(|m| m.modified()) {
            out.set_modified(time)?;
        }
        out.sync_all()?;
        copied += 1;
    }
    Ok(Outcome::Imported {
        files: copied,
        skipped,
    })
}

fn rename_when_free(from: &Path, to: &Path) -> io::Result<()> {
    let mut tries = 1;
    loop {
        match fs::rename(from, to) {
            Err(_) if tries < RENAME_TRIES => tries += 1,
            result => return result,
        }
        thread::sleep(RENAME_WAIT);
    }
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeMap;
    use std::time::SystemTime;

    use polymine_core::{Level, TilingId};

    use super::*;
    use crate::app::App;
    use crate::session::NewGameRequest;

    /// A scratch folder with an installed copy's data and room for the new one.
    struct Folders {
        root: tempfile::TempDir,
    }

    impl Folders {
        fn new() -> Self {
            Self {
                root: tempfile::tempdir().unwrap(),
            }
        }

        fn installed(&self) -> PathBuf {
            self.root.path().join("Roaming").join("Polymine")
        }

        fn own(&self) -> PathBuf {
            self.root.path().join("LocalState").join("Polymine")
        }

        fn write(&self, file: &str, contents: &str) {
            let path = self.installed().join(file);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(path, contents).unwrap();
        }

        fn import(&self) -> Outcome {
            on_first_start(&self.installed(), &self.own()).unwrap()
        }
    }

    /// Every file under `dir`, with its contents and time.
    fn tree(dir: &Path) -> BTreeMap<PathBuf, (Vec<u8>, SystemTime)> {
        let mut found = BTreeMap::new();
        let mut folders = vec![dir.to_path_buf()];
        while let Some(folder) = folders.pop() {
            for entry in fs::read_dir(folder).into_iter().flatten().flatten() {
                let path = entry.path();
                if path.is_dir() {
                    folders.push(path);
                } else {
                    let time = fs::metadata(&path).unwrap().modified().unwrap();
                    let name = path.strip_prefix(dir).unwrap().to_path_buf();
                    found.insert(name, (fs::read(&path).unwrap(), time));
                }
            }
        }
        found
    }

    fn imported(files: usize) -> Outcome {
        Outcome::Imported {
            files,
            skipped: Vec::new(),
        }
    }

    #[test]
    fn copies_the_players_files_and_leaves_the_originals_alone() {
        let folders = Folders::new();
        let wanted = [
            "settings.json",
            "history.jsonl",
            "game.json",
            "saves/one.json",
            "themes/mine/theme.css",
            "themes/mine/flag.svg",
        ];
        for file in wanted {
            folders.write(file, file);
        }
        for file in [
            "window.json",
            "updates.json",
            "history.jsonl.lock",
            "saves/one.json.tmp",
            "instances/lab/settings.json",
            "themes/mine/.git/config",
            "themes/stray.css",
        ] {
            folders.write(file, "left behind");
        }
        let old = SystemTime::now() - Duration::from_hours(24);
        File::options()
            .write(true)
            .open(folders.installed().join("saves/one.json"))
            .unwrap()
            .set_modified(old)
            .unwrap();
        let before = tree(&folders.installed());

        assert_eq!(folders.import(), imported(wanted.len()));

        assert_eq!(tree(&folders.installed()), before);
        let own = tree(&folders.own());
        assert_eq!(own.len(), wanted.len());
        for file in wanted {
            let file = Path::new(file);
            assert_eq!(own[file], before[file], "{}", file.display());
        }
        assert!(!staging_dir(&folders.own()).exists());
    }

    #[test]
    fn does_nothing_on_a_later_start() {
        let folders = Folders::new();
        folders.write("settings.json", "installed");
        folders.write("game.json", "installed");
        fs::create_dir_all(folders.own()).unwrap();
        fs::write(folders.own().join("settings.json"), "own").unwrap();
        let before = tree(&folders.own());
        assert_eq!(folders.import(), Outcome::NotFirstStart);
        assert_eq!(tree(&folders.own()), before);
    }

    #[test]
    fn does_nothing_without_an_installed_copy() {
        let folders = Folders::new();
        assert_eq!(folders.import(), Outcome::NothingToImport);
        folders.write("window.json", "{}");
        assert_eq!(folders.import(), Outcome::NothingToImport);
        assert!(!folders.own().exists());
        assert!(!staging_dir(&folders.own()).exists());
    }

    #[test]
    fn an_empty_folder_still_counts_as_the_first_start() {
        let folders = Folders::new();
        folders.write("settings.json", "installed");
        fs::create_dir_all(folders.own()).unwrap();
        assert_eq!(folders.import(), imported(1));
    }

    #[test]
    fn starts_over_after_an_import_that_was_cut_short() {
        let folders = Folders::new();
        folders.write("settings.json", "whole");
        folders.write("history.jsonl", "whole");
        let staging = staging_dir(&folders.own());
        fs::create_dir_all(&staging).unwrap();
        fs::write(staging.join("settings.json"), "wh").unwrap();
        fs::write(staging.join("stale.json"), "stale").unwrap();

        assert_eq!(folders.import(), imported(2));

        let own = tree(&folders.own());
        assert_eq!(own.len(), 2);
        assert_eq!(own[Path::new("settings.json")].0, b"whole");
        assert!(!staging.exists());
    }

    #[test]
    fn a_failed_import_leaves_nothing_behind() {
        let folders = Folders::new();
        folders.write("settings.json", "installed");
        // A file where the new folder's parent belongs makes every write fail.
        fs::write(folders.root.path().join("LocalState"), "").unwrap();
        let before = tree(&folders.installed());
        assert!(on_first_start(&folders.installed(), &folders.own()).is_err());
        assert_eq!(tree(&folders.installed()), before);
    }

    #[cfg(windows)]
    #[test]
    fn skips_a_file_another_program_holds() {
        use std::os::windows::fs::OpenOptionsExt;

        let folders = Folders::new();
        folders.write("history.jsonl", "games");
        folders.write("themes/mine/theme.css", "held");
        let held = File::options()
            .read(true)
            .share_mode(0)
            .open(folders.installed().join("themes/mine/theme.css"))
            .unwrap();
        assert_eq!(
            folders.import(),
            Outcome::Imported {
                files: 1,
                skipped: vec![Path::new("themes").join("mine").join("theme.css")],
            }
        );
        drop(held);
        assert_eq!(tree(&folders.own()).len(), 1);
    }

    #[test]
    fn the_app_carries_on_with_the_imported_game() {
        let folders = Folders::new();
        let load = |dir: &Path| App::load(Some(dir), Some(dir));
        let installed = load(&folders.installed());
        let request = |level| NewGameRequest {
            tiling: TilingId::Square,
            level,
            custom: None,
        };
        installed.new_game(request(Level::Beginner)).unwrap();
        while installed.assist(true).unwrap().is_some() {}
        installed.new_game(request(Level::Amateur)).unwrap();
        installed.assist(true).unwrap();
        installed.save_as("kept").unwrap();
        installed.save_game().unwrap();
        installed
            .update_settings(crate::settings::Settings {
                level: Level::Amateur,
                ..installed.settings()
            })
            .unwrap();
        let playing = installed.snapshot().config;

        assert!(matches!(folders.import(), Outcome::Imported { .. }));

        let own = load(&folders.own());
        assert_eq!(own.snapshot().config, playing);
        assert_eq!(own.settings(), installed.settings());
        assert_eq!(own.list_saves(), installed.list_saves());
        let history = |dir: PathBuf| fs::read(dir.join(HISTORY_FILE)).unwrap();
        assert_eq!(history(folders.own()), history(folders.installed()));
    }
}
