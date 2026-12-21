//! The Microsoft Store edition: whether this process runs from an MSIX package,
//! and the folders Windows keeps for that package.
//!
//! Windows may redirect what a packaged app writes elsewhere under `AppData` to
//! a private copy, and whether it does depends on which folders already exist.
//! The package's own folders are never redirected, other programs see them at
//! the same path, and Windows removes them with the app.

use std::path::{Path, PathBuf};
use std::sync::OnceLock;

use crate::instance::DIR_NAME;

/// The package this process runs from.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Package {
    /// For the player's files.
    pub data: PathBuf,
    /// For files that can be made again: logs, the webview's data, and the
    /// registry of running instances. Windows leaves it out of backups.
    pub cache: PathBuf,
}

impl Package {
    /// The folders of the package `family`, under the user's `local` data folder.
    pub fn new(local: &Path, family: &str) -> Self {
        let own = local.join("Packages").join(family);
        Self {
            data: own.join("LocalState").join(DIR_NAME),
            cache: own.join("LocalCache").join(DIR_NAME),
        }
    }
}

/// The package this process runs from, or `None` for every other copy.
pub fn current() -> Option<&'static Package> {
    static CURRENT: OnceLock<Option<Package>> = OnceLock::new();
    CURRENT
        .get_or_init(|| {
            let local = dirs::data_local_dir().unwrap_or_else(std::env::temp_dir);
            family().map(|family| Package::new(&local, &family))
        })
        .as_ref()
}

#[cfg(windows)]
fn family() -> Option<String> {
    let package = windows::ApplicationModel::Package::Current().ok()?;
    let name = package.Id().and_then(|id| id.FamilyName()).ok()?;
    Some(name.to_string())
}

#[cfg(not(windows))]
fn family() -> Option<String> {
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_package_keeps_its_files_in_its_own_folders() {
        let package = Package::new(Path::new("local"), "Some.App_abc123");
        let own = Path::new("local").join("Packages").join("Some.App_abc123");
        assert_eq!(package.data, own.join("LocalState").join("Polymine"));
        assert_eq!(package.cache, own.join("LocalCache").join("Polymine"));
    }

    #[test]
    fn a_test_run_is_not_packaged() {
        assert_eq!(current(), None);
    }
}
