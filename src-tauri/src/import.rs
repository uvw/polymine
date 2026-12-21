//! The Microsoft Store edition's import: copies the player's files from an
//! installed Polymine, since the two editions keep their data apart.
//!
//! The installed copy's files are only read, and may be in use. Each file
//! arrives whole or not at all, and never replaces one already here. A game or
//! save that finds its place taken comes along as a save under another name.
//! `imported.json` lists what couldn't be copied, so a later start tries only
//! that, and a save the player deletes here doesn't come back.

use std::collections::{HashSet, VecDeque};
use std::fs::{self, File};
use std::io::{self, Write};
use std::path::{Path, PathBuf};

use polymine_core::GameRecord;
use polymine_ipc::history::{HISTORY_FILE, ends_mid_line, for_each_line, lock};
use polymine_ipc::themes::{MAX_THEME_BYTES, THEMES_DIR};
use serde::{Deserialize, Serialize};

const RECORD_FILE: &str = "imported.json";
const GAME_FILE: &str = "game.json";
const SAVES_DIR: &str = "saves";
/// The save a game in play becomes when another is already in play here.
const GAME_SAVE_NAME: &str = "Imported game";
/// What the first start copies. The window's place, the logs, and named
/// instances stay behind.
const EVERYTHING: [&str; 5] = [
    "settings.json",
    HISTORY_FILE,
    GAME_FILE,
    SAVES_DIR,
    THEMES_DIR,
];

/// What `imported.json` holds.
#[derive(Debug, Default, Serialize, Deserialize)]
struct Record {
    /// Files and folders still to copy, relative to the installed copy's folder.
    missing: Vec<String>,
}

#[derive(Debug, Default)]
pub struct Imported {
    pub copied: usize,
    /// What couldn't be copied, relative to the installed copy's folder, and why.
    pub missing: Vec<(PathBuf, io::Error)>,
}

/// Copies the settings, history, game in play, named saves, and player themes
/// in `installed` to `own` on the first start, and what that one missed on
/// later ones.
pub fn run(installed: &Path, own: &Path) -> io::Result<Imported> {
    let record = own.join(RECORD_FILE);
    let missing = match fs::read(&record) {
        Ok(text) => {
            serde_json::from_slice::<Record>(&text)
                .unwrap_or_default()
                .missing
        }
        Err(e) if e.kind() == io::ErrorKind::NotFound => EVERYTHING.map(str::to_owned).to_vec(),
        Err(e) => return Err(e),
    };
    let mut imported = Imported::default();
    if missing.is_empty() {
        return Ok(imported);
    }
    let mut queue: VecDeque<PathBuf> = missing.into_iter().map(PathBuf::from).collect();
    while let Some(item) = queue.pop_front() {
        let done = if is_folder(&item) {
            files_in(installed, &item).map(|found| queue.extend(found))
        } else {
            copy(installed, own, &item).map(|copied| imported.copied += usize::from(copied))
        };
        if let Err(e) = done {
            imported.missing.push((item, e));
        }
    }
    let missing = imported
        .missing
        .iter()
        .map(|(item, _)| item.to_string_lossy().into_owned())
        .collect();
    let text = serde_json::to_vec(&Record { missing }).map_err(io::Error::other)?;
    crate::files::replace(&record, &text)?;
    Ok(imported)
}

/// Whether `item` is the saves folder, the themes folder, or a theme.
fn is_folder(item: &Path) -> bool {
    let themes = Path::new(THEMES_DIR);
    item == Path::new(SAVES_DIR) || item == themes || item.parent() == Some(themes)
}

/// What to copy from `folder`, relative to `installed`. A link is neither a
/// file nor a folder, so links are left out.
fn files_in(installed: &Path, folder: &Path) -> io::Result<Vec<PathBuf>> {
    let entries = match fs::read_dir(installed.join(folder)) {
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(Vec::new()),
        entries => entries?,
    };
    let mut found = Vec::new();
    for entry in entries {
        let entry = entry?;
        let kind = entry.file_type()?;
        let path = folder.join(entry.file_name());
        let wanted = if folder == Path::new(THEMES_DIR) {
            kind.is_dir()
        } else if folder == Path::new(SAVES_DIR) {
            kind.is_file() && path.extension().is_some_and(|x| x == "json")
        } else {
            // A theme never holds a file this big, so it's something else.
            kind.is_file() && entry.metadata()?.len() <= MAX_THEME_BYTES
        };
        if wanted {
            found.push(path);
        }
    }
    Ok(found)
}

/// Copies `file`, and says whether anything was written. When `own` has that
/// file, it stays, and only games are added beside it.
fn copy(installed: &Path, own: &Path, file: &Path) -> io::Result<bool> {
    let source = installed.join(file);
    let contents = match fs::read(&source) {
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(false),
        contents => contents?,
    };
    let target = own.join(file);
    let saves = own.join(SAVES_DIR);
    if !target.try_exists()? {
        write_dated(&source, &contents, &target)?;
        Ok(true)
    } else if file == Path::new(HISTORY_FILE) {
        add_games(&target, &contents)
    } else if file == Path::new(GAME_FILE) {
        // An import cut short may have copied this very game already.
        Ok(fs::read(&target)? != contents && add_save(&source, &contents, &saves, GAME_SAVE_NAME)?)
    } else if file.parent() == Some(Path::new(SAVES_DIR)) {
        let name = file.file_stem().unwrap_or_default().to_string_lossy();
        add_save(&source, &contents, &saves, &name)
    } else {
        Ok(false)
    }
}

/// Writes `contents` to `target` with the time of `source`, which the Saves
/// dialog sorts by.
fn write_dated(source: &Path, contents: &[u8], target: &Path) -> io::Result<()> {
    crate::files::replace(target, contents)?;
    let dated = fs::metadata(source)
        .and_then(|m| m.modified())
        .and_then(|time| File::options().write(true).open(target)?.set_modified(time));
    if let Err(e) = dated {
        log::warn!("could not keep the time of {}: {e}", target.display());
    }
    Ok(())
}

/// Adds the game `contents` to `saves` under the first free name `name` leads
/// to, unless one of the saves it passes is the same game.
fn add_save(source: &Path, contents: &[u8], saves: &Path, name: &str) -> io::Result<bool> {
    let mut n = 1;
    loop {
        let target = saves.join(format!("{}.json", crate::saves::numbered(name, n)));
        match fs::read(&target) {
            Ok(here) if here == contents => return Ok(false),
            Ok(_) => n += 1,
            Err(e) if e.kind() == io::ErrorKind::NotFound => {
                write_dated(source, contents, &target)?;
                return Ok(true);
            }
            Err(e) => return Err(e),
        }
    }
}

/// One line of a history file, for telling whether another file has it too.
#[derive(PartialEq, Eq, Hash)]
enum Line {
    Game(GameRecord),
    Unreadable(Vec<u8>),
}

impl Line {
    fn new(line: &[u8]) -> Self {
        serde_json::from_slice(line).map_or_else(|_| Self::Unreadable(line.to_vec()), Self::Game)
    }
}

/// Appends the lines of `contents` that `history` lacks. The file is already
/// there when `polymine-cli sync` ran before the first start, or when a game
/// ended here before a second try.
fn add_games(history: &Path, contents: &[u8]) -> io::Result<bool> {
    let _lock = lock(history)?;
    let mut known = HashSet::new();
    for_each_line(history, |line| {
        known.insert(Line::new(line));
    })?;
    let mut text = Vec::new();
    for line in contents.split(|&b| b == b'\n') {
        if !line.trim_ascii().is_empty() && known.insert(Line::new(line)) {
            text.extend_from_slice(line);
            text.push(b'\n');
        }
    }
    if text.is_empty() {
        return Ok(false);
    }
    let mut file = File::options().read(true).append(true).open(history)?;
    if ends_mid_line(&mut file)? {
        text.insert(0, b'\n');
    }
    file.write_all(&text)?;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeMap;
    use std::time::{Duration, SystemTime};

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

        /// Imports, and returns how many files came along and what's missing.
        fn import(&self) -> (usize, Vec<PathBuf>) {
            let imported = run(&self.installed(), &self.own()).unwrap();
            let missing = imported.missing.into_iter().map(|(item, _)| item);
            (imported.copied, missing.collect())
        }

        fn write_own(&self, file: &str, contents: &str) {
            let path = self.own().join(file);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(path, contents).unwrap();
        }

        /// The new folder's files, without the import's own record.
        fn own_tree(&self) -> BTreeMap<PathBuf, (Vec<u8>, SystemTime)> {
            let mut own = tree(&self.own());
            assert!(own.remove(Path::new(RECORD_FILE)).is_some());
            own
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

    fn game(player: &str, finished_at: i64) -> String {
        serde_json::json!({
            "player": player, "tiling": "square", "level": "beginner", "cols": 9, "rows": 9,
            "mines": 10, "outcome": "won", "durationMs": 1000, "clicks": 5, "opened": 71,
            "safeCells": 71, "assisted": false, "finishedAt": finished_at
        })
        .to_string()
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

        assert_eq!(folders.import(), (wanted.len(), Vec::new()));

        assert_eq!(tree(&folders.installed()), before);
        let own = folders.own_tree();
        assert_eq!(own.len(), wanted.len());
        for file in wanted {
            let file = Path::new(file);
            assert_eq!(own[file], before[file], "{}", file.display());
        }
    }

    #[test]
    fn a_later_start_brings_nothing_back() {
        let folders = Folders::new();
        folders.write("game.json", "installed");
        folders.write("saves/one.json", "installed");
        assert_eq!(folders.import(), (2, Vec::new()));
        fs::remove_file(folders.own().join("game.json")).unwrap();
        fs::remove_file(folders.own().join("saves/one.json")).unwrap();
        assert_eq!(folders.import(), (0, Vec::new()));
        assert!(folders.own_tree().is_empty());
    }

    #[test]
    fn a_copy_installed_later_is_never_imported() {
        let folders = Folders::new();
        assert_eq!(folders.import(), (0, Vec::new()));
        folders.write("game.json", "installed");
        assert_eq!(folders.import(), (0, Vec::new()));
        assert!(folders.own_tree().is_empty());
    }

    #[test]
    fn keeps_what_the_new_folder_already_holds() {
        let folders = Folders::new();
        folders.write("settings.json", "installed");
        folders.write("game.json", "installed");
        folders.write_own("game.json", "own");
        folders.write_own("instances/lab/settings.json", "own");
        assert_eq!(folders.import(), (2, Vec::new()));
        let own = folders.own_tree();
        assert_eq!(own.len(), 4);
        assert_eq!(own[Path::new("settings.json")].0, b"installed");
        assert_eq!(own[Path::new("game.json")].0, b"own");
        let save = Path::new(SAVES_DIR).join("Imported game.json");
        assert_eq!(own[&save].0, b"installed");
    }

    #[test]
    fn adds_the_games_a_history_already_here_lacks() {
        let folders = Folders::new();
        let (shared, old, new) = (game("a", 1), game("a", 2), game("a", 3));
        folders.write("history.jsonl", &format!("{shared}\nbroken\n\n{old}\n"));
        // The same game with its fields spaced out, and a line cut short.
        let spaced = shared.replace(':', ": ");
        folders.write_own("history.jsonl", &format!("{spaced}\n{new}\ntorn"));

        assert_eq!(folders.import(), (1, Vec::new()));

        let own = fs::read_to_string(folders.own().join("history.jsonl")).unwrap();
        assert_eq!(own, format!("{spaced}\n{new}\ntorn\nbroken\n{old}\n"));
    }

    #[test]
    fn tries_again_what_it_could_not_write() {
        let folders = Folders::new();
        folders.write("history.jsonl", "games");
        folders.write("saves/one.json", "one");
        folders.write("saves/two.json", "two");
        // A file where the saves folder belongs makes every save fail.
        folders.write_own("saves", "in the way");
        let (copied, missing) = folders.import();
        assert_eq!((copied, missing.len()), (1, 2));

        fs::remove_file(folders.own().join("saves")).unwrap();
        fs::remove_file(folders.own().join("history.jsonl")).unwrap();
        fs::remove_file(folders.installed().join("saves/two.json")).unwrap();
        assert_eq!(folders.import(), (1, Vec::new()));
        let own = folders.own_tree();
        assert_eq!(own.len(), 1);
        assert_eq!(own[Path::new("saves").join("one.json").as_path()].0, b"one");
    }

    #[test]
    fn a_folder_it_cannot_list_waits_for_the_next_start() {
        let folders = Folders::new();
        folders.write("settings.json", "installed");
        folders.write("saves", "not a folder");
        assert_eq!(folders.import(), (1, vec![PathBuf::from("saves")]));

        fs::remove_file(folders.installed().join("saves")).unwrap();
        folders.write("saves/one.json", "one");
        assert_eq!(folders.import(), (1, Vec::new()));
    }

    #[test]
    fn an_import_that_cannot_write_leaves_the_originals_alone() {
        let folders = Folders::new();
        folders.write("settings.json", "installed");
        // A file where the new folder's parent belongs makes every write fail.
        fs::write(folders.root.path().join("LocalState"), "").unwrap();
        let before = tree(&folders.installed());
        assert!(run(&folders.installed(), &folders.own()).is_err());
        assert_eq!(tree(&folders.installed()), before);
    }

    #[test]
    fn a_retry_brings_games_whose_place_is_taken_as_saves() {
        let folders = Folders::new();
        let load = |dir: &Path| App::load(Some(dir), Some(dir));
        let play = |app: &App, tiling| {
            let request = NewGameRequest {
                tiling,
                level: Level::Amateur,
                custom: None,
            };
            app.new_game(request).unwrap();
            app.assist(true).unwrap();
            app.save_as("kept").unwrap();
            app.save_game().unwrap();
        };
        // A folder can't be read as a file, so the game and the saves wait.
        folders.write("game.json/in the way", "");
        folders.write("saves", "in the way");
        assert_eq!(folders.import().1.len(), 2);
        fs::remove_dir_all(folders.installed().join("game.json")).unwrap();
        fs::remove_file(folders.installed().join("saves")).unwrap();
        play(&load(&folders.installed()), TilingId::Square);

        play(&load(&folders.own()), TilingId::Kite);
        let before = folders.own_tree();
        assert_eq!(folders.import(), (2, Vec::new()));

        let after = folders.own_tree();
        assert!(before.iter().all(|(file, held)| after[file] == *held));
        let own = load(&folders.own());
        assert_eq!(own.snapshot().config.tiling, TilingId::Kite);
        let mut saves: Vec<_> = own
            .list_saves()
            .into_iter()
            .map(|save| (save.name, save.tiling))
            .collect();
        saves.sort_by(|a, b| a.0.cmp(&b.0));
        assert_eq!(
            saves,
            [
                ("Imported game".to_owned(), TilingId::Square),
                ("kept".to_owned(), TilingId::Kite),
                ("kept 2".to_owned(), TilingId::Square),
            ]
        );
        let game = own.load_save("Imported game").unwrap();
        assert_eq!(game.config.tiling, TilingId::Square);
    }

    #[test]
    fn an_import_cut_short_adds_no_game_twice() {
        let folders = Folders::new();
        folders.write("game.json", "playing");
        folders.write("saves/one.json", "one");
        assert_eq!(folders.import(), (2, Vec::new()));
        // Without its record, the import starts over.
        fs::remove_file(folders.own().join(RECORD_FILE)).unwrap();
        assert_eq!(folders.import(), (0, Vec::new()));
        assert_eq!(folders.own_tree().len(), 2);
    }

    #[cfg(windows)]
    #[test]
    fn a_history_another_program_holds_comes_along_later() {
        use std::os::windows::fs::OpenOptionsExt;

        let folders = Folders::new();
        let (old, new) = (game("a", 1), game("a", 2));
        folders.write("history.jsonl", &format!("{old}\n"));
        folders.write("game.json", "playing");
        let held = File::options()
            .read(true)
            .share_mode(0)
            .open(folders.installed().join("history.jsonl"))
            .unwrap();
        assert_eq!(folders.import(), (1, vec![PathBuf::from("history.jsonl")]));
        drop(held);

        folders.write_own("history.jsonl", &format!("{new}\n"));
        assert_eq!(folders.import(), (1, Vec::new()));
        let own = fs::read_to_string(folders.own().join("history.jsonl")).unwrap();
        assert_eq!(own, format!("{new}\n{old}\n"));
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

        assert_eq!(folders.import().1, Vec::<PathBuf>::new());

        let own = load(&folders.own());
        assert_eq!(own.snapshot().config, playing);
        assert_eq!(own.settings(), installed.settings());
        assert_eq!(own.list_saves(), installed.list_saves());
        let history = |dir: PathBuf| fs::read(dir.join(HISTORY_FILE)).unwrap();
        assert_eq!(history(folders.own()), history(folders.installed()));
    }
}
