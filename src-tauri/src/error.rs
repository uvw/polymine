//! Errors returned to the UI.

use std::collections::BTreeMap;
use std::fmt;

use polymine_core::{ConfigError, GameError};
use serde::{Serialize, Serializer};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum AppError {
    #[error(transparent)]
    Game(#[from] GameError),
    /// The board has `len` cells, so `cell` names none of them.
    #[error("cell {cell} is outside the board")]
    InvalidCell { cell: u32, len: u32 },
    #[error("could not save data: {0}")]
    Io(#[from] std::io::Error),
    #[error(transparent)]
    Theme(#[from] polymine_ipc::themes::ThemeError),
    #[error("this system has no data folder for themes")]
    NoThemesFolder,
    #[error("could not open the themes folder: {0}")]
    OpenFolder(std::io::Error),
    #[error(
        r#"{0:?} can't name a save. Use 1 to 40 characters, without < > : " / \ | ? * or control characters. Don't end it with a dot or use a Windows device name such as CON or COM1."#
    )]
    SaveName(String),
    #[error("there's no save named {0:?}")]
    NoSave(String),
    #[error("only a game in play can be saved")]
    NothingToSave,
    #[error("this system has no data folder for saves")]
    NoSavesFolder,
    #[error("this copy of Polymine doesn't update itself")]
    UpdatesOff,
    #[error("could not check for updates: {0}")]
    UpdateCheck(UpdateProblem),
    #[error("there's no update to install; check for updates first")]
    NoUpdate,
    #[error("the update is already installing")]
    UpdateBusy,
    #[error("could not install the update: {0}")]
    UpdateInstall(UpdateProblem),
    #[error("could not open the link in the browser: {0}")]
    OpenLink(std::io::Error),
    /// The command of that name panicked; see [`crate::guard`].
    #[error("{0} failed with an internal error; the log has the details")]
    Panicked(&'static str),
}

/// Why checking for or installing an update failed, in the terms the player
/// can act on.
#[derive(Debug)]
pub enum UpdateProblem {
    Offline,
    NoInfo,
    BadSignature,
    Other(String),
}

impl fmt::Display for UpdateProblem {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Offline => f.write_str("Polymine couldn't reach GitHub"),
            Self::NoInfo => f.write_str("GitHub has no update information for this copy yet"),
            Self::BadSignature => {
                f.write_str("the download didn't match its signature, so nothing was installed")
            }
            Self::Other(message) => f.write_str(message),
        }
    }
}

impl From<ConfigError> for AppError {
    fn from(e: ConfigError) -> Self {
        Self::Game(e.into())
    }
}

/// What the UI receives for a failed command: a code it turns into a sentence
/// in the player's language, the values that sentence names, and the English
/// message, which goes to the log.
#[derive(Debug, Serialize, specta::Type)]
pub struct ErrorReply {
    pub code: ErrorCode,
    pub params: BTreeMap<String, ErrorParam>,
    pub detail: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub enum ErrorCode {
    BoardSize,
    MineCount,
    MineLayout,
    InvalidCell,
    SaveFailed,
    Theme,
    NoThemesFolder,
    OpenFolder,
    SaveName,
    NoSave,
    NothingToSave,
    NoSavesFolder,
    UpdatesOff,
    UpdateOffline,
    UpdateNoInfo,
    UpdateBadSignature,
    UpdateFailed,
    NoUpdate,
    UpdateBusy,
    OpenLink,
    Internal,
}

#[derive(Debug, Serialize, specta::Type)]
#[serde(untagged)]
pub enum ErrorParam {
    Number(u32),
    Text(String),
}

impl AppError {
    /// The code and values the UI words the error with.
    pub fn reply(&self) -> ErrorReply {
        let mut params = BTreeMap::new();
        let mut number = |name: &str, value: u32| {
            params.insert(name.to_owned(), ErrorParam::Number(value));
        };
        let code = match self {
            Self::Game(GameError::Config(ConfigError::Size { cols, rows })) => {
                number("cols", *cols);
                number("rows", *rows);
                number("min", polymine_core::config::MIN_SIDE);
                number("max", polymine_core::config::MAX_SIDE);
                ErrorCode::BoardSize
            }
            Self::Game(GameError::Config(ConfigError::Mines { mines, max, .. })) => {
                number("count", *mines);
                number("max", *max);
                ErrorCode::MineCount
            }
            Self::Game(GameError::MineLayout(_)) => ErrorCode::MineLayout,
            Self::InvalidCell { .. } => ErrorCode::InvalidCell,
            Self::Io(_) => ErrorCode::SaveFailed,
            Self::Theme(_) => ErrorCode::Theme,
            Self::NoThemesFolder => ErrorCode::NoThemesFolder,
            Self::OpenFolder(_) => ErrorCode::OpenFolder,
            Self::SaveName(name) | Self::NoSave(name) => {
                params.insert("name".to_owned(), ErrorParam::Text(name.clone()));
                if matches!(self, Self::SaveName(_)) {
                    ErrorCode::SaveName
                } else {
                    ErrorCode::NoSave
                }
            }
            Self::NothingToSave => ErrorCode::NothingToSave,
            Self::NoSavesFolder => ErrorCode::NoSavesFolder,
            Self::UpdatesOff => ErrorCode::UpdatesOff,
            Self::UpdateCheck(problem) | Self::UpdateInstall(problem) => match problem {
                UpdateProblem::Offline => ErrorCode::UpdateOffline,
                UpdateProblem::NoInfo => ErrorCode::UpdateNoInfo,
                UpdateProblem::BadSignature => ErrorCode::UpdateBadSignature,
                UpdateProblem::Other(_) => ErrorCode::UpdateFailed,
            },
            Self::NoUpdate => ErrorCode::NoUpdate,
            Self::UpdateBusy => ErrorCode::UpdateBusy,
            Self::OpenLink(_) => ErrorCode::OpenLink,
            Self::Panicked(_) => ErrorCode::Internal,
        };
        ErrorReply {
            code,
            params,
            detail: self.to_string(),
        }
    }
}

/// Tauri sends command errors to JavaScript as an [`ErrorReply`].
impl Serialize for AppError {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        self.reply().serialize(serializer)
    }
}

impl specta::Type for AppError {
    fn definition(types: &mut specta::Types) -> specta::datatype::DataType {
        ErrorReply::definition(types)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn reply(error: &AppError) -> serde_json::Value {
        serde_json::to_value(error).unwrap()
    }

    #[test]
    fn errors_reach_the_ui_as_a_code_its_values_and_the_english_detail() {
        let error = AppError::from(std::io::Error::other("disk full"));
        assert_eq!(
            reply(&error),
            serde_json::json!({
                "code": "saveFailed",
                "params": {},
                "detail": "could not save data: disk full",
            })
        );
    }

    #[test]
    fn a_board_size_names_its_limits_and_the_size_asked_for() {
        let config = polymine_core::GameConfig::custom(polymine_core::TilingId::Square, 1, 2, 1);
        let reply = reply(&AppError::from(config.unwrap_err()));
        assert_eq!(reply["code"], "boardSize");
        assert_eq!(
            reply["params"],
            serde_json::json!({ "cols": 1, "rows": 2, "min": 3, "max": 200 })
        );
    }

    #[test]
    fn a_save_name_comes_back_as_text() {
        let reply = reply(&AppError::SaveName("CON".into()));
        assert_eq!(reply["code"], "saveName");
        assert_eq!(reply["params"], serde_json::json!({ "name": "CON" }));
    }

    #[test]
    fn updater_problems_each_have_a_code() {
        let codes = [
            (UpdateProblem::Offline, "updateOffline"),
            (UpdateProblem::NoInfo, "updateNoInfo"),
            (UpdateProblem::BadSignature, "updateBadSignature"),
            (
                UpdateProblem::Other("Unsupported OS".into()),
                "updateFailed",
            ),
        ];
        for (problem, code) in codes {
            assert_eq!(reply(&AppError::UpdateCheck(problem))["code"], code);
        }
        let install = reply(&AppError::UpdateInstall(UpdateProblem::Offline));
        assert_eq!(install["code"], "updateOffline");
    }

    #[test]
    fn a_panic_keeps_the_command_name_out_of_the_sentence() {
        let reply = reply(&AppError::Panicked("install_update"));
        assert_eq!(reply["code"], "internal");
        assert_eq!(reply["params"], serde_json::json!({}));
        assert!(reply["detail"].as_str().unwrap().contains("install_update"));
    }

    #[test]
    fn a_link_that_wont_open_says_link() {
        let error = AppError::OpenLink(std::io::Error::other("no browser"));
        assert_eq!(reply(&error)["code"], "openLink");
        assert!(!error.to_string().contains("release notes"), "{error}");
    }

    #[test]
    fn config_errors_convert_through_game_errors() {
        let config = polymine_core::GameConfig::custom(polymine_core::TilingId::Square, 1, 1, 1);
        let error = AppError::from(config.unwrap_err());
        assert!(matches!(error, AppError::Game(_)));
        assert!(error.to_string().contains("board sides"));
    }
}
