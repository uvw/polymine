//! Startup failures the player can see. A Windows release build has no
//! console, so an error printed there reaches nobody.

/// Reports `message` and ends the process with `code`. Release builds on
/// Windows also show it in a message box.
pub fn exit(message: &str, code: i32) -> ! {
    eprintln!("polymine: {message}");
    #[cfg(target_os = "windows")]
    if !cfg!(debug_assertions) {
        message_box::show(message);
    }
    std::process::exit(code)
}

/// Ends the process after Tauri failed to build the app. On Windows that's
/// most often a missing webview runtime, so the message names it. The window
/// never opened, so the words come from the system's language here.
pub fn start_failed(error: &tauri::Error) -> ! {
    let words = startup_words(&system_language());
    let mut message = words.failed.replace("{error}", &error.to_string());
    if cfg!(target_os = "windows") {
        message.push_str("\n\n");
        message.push_str(words.webview2);
    }
    exit(&message, 1)
}

/// What a startup failure says: the sentence around the error, and the
/// hint that names the webview runtime.
#[derive(Debug, PartialEq, Eq)]
struct StartupWords {
    failed: &'static str,
    webview2: &'static str,
}

/// The startup words for a BCP 47 tag such as `de-DE` or `zh-TW`, in English
/// when Polymine doesn't have the language.
fn startup_words(tag: &str) -> StartupWords {
    let tag = tag.to_ascii_lowercase();
    let base = tag.split(['-', '_']).next().unwrap_or("");
    let traditional = ["hant", "tw", "hk", "mo"]
        .iter()
        .any(|part| tag.split(['-', '_']).any(|p| p == *part));
    let (failed, webview2) = match base {
        "ar" => (
            "تعذّر تشغيل Polymine: {error}",
            "يحتاج Polymine إلى Microsoft Edge WebView2 Runtime، المضمَّن في Windows 11.",
        ),
        "de" => (
            "Polymine konnte nicht starten: {error}",
            "Polymine braucht die Microsoft Edge WebView2 Runtime, die in Windows 11 enthalten ist.",
        ),
        "es" => (
            "Polymine no pudo iniciarse: {error}",
            "Polymine necesita Microsoft Edge WebView2 Runtime, que viene incluido en Windows 11.",
        ),
        "fa" => (
            "Polymine اجرا نشد: {error}",
            "Polymine به Microsoft Edge WebView2 Runtime نیاز دارد که در Windows 11 وجود دارد.",
        ),
        "fr" => (
            "Polymine n’a pas pu démarrer : {error}",
            "Polymine a besoin de Microsoft Edge WebView2 Runtime, inclus dans Windows 11.",
        ),
        "he" => (
            "לא ניתן להפעיל את Polymine: {error}",
            "Polymine זקוק ל-Microsoft Edge WebView2 Runtime, שכלול ב-Windows 11.",
        ),
        "id" => (
            "Polymine tidak dapat dimulai: {error}",
            "Polymine memerlukan Microsoft Edge WebView2 Runtime, yang sudah ada di Windows 11.",
        ),
        "it" => (
            "Impossibile avviare Polymine: {error}",
            "Polymine richiede Microsoft Edge WebView2 Runtime, incluso in Windows 11.",
        ),
        "ja" => (
            "Polymine を起動できませんでした: {error}",
            "Polymine には Microsoft Edge WebView2 ランタイムが必要です。Windows 11 には含まれています。",
        ),
        "ko" => (
            "Polymine을 시작할 수 없습니다: {error}",
            "Polymine을 실행하려면 Microsoft Edge WebView2 런타임이 필요합니다. Windows 11에는 기본으로 포함되어 있습니다.",
        ),
        "pl" => (
            "Nie udało się uruchomić Polymine: {error}",
            "Polymine wymaga środowiska Microsoft Edge WebView2 Runtime, które jest częścią Windows 11.",
        ),
        "pt" => (
            "Não foi possível iniciar o Polymine: {error}",
            "O Polymine precisa do Microsoft Edge WebView2 Runtime, que já vem no Windows 11.",
        ),
        "ru" => (
            "Не удалось запустить Polymine: {error}",
            "Для Polymine нужна среда Microsoft Edge WebView2 Runtime, которая входит в Windows 11.",
        ),
        "tr" => (
            "Polymine başlatılamadı: {error}",
            "Polymine, Windows 11 ile birlikte gelen Microsoft Edge WebView2 Runtime'a ihtiyaç duyar.",
        ),
        "uk" => (
            "Не вдалося запустити Polymine: {error}",
            "Для Polymine потрібне середовище Microsoft Edge WebView2 Runtime, яке входить до Windows 11.",
        ),
        "zh" if traditional => (
            "Polymine 無法啟動：{error}",
            "Polymine 需要 Microsoft Edge WebView2 Runtime，Windows 11 已內建。",
        ),
        "zh" => (
            "Polymine 无法启动：{error}",
            "Polymine 需要 Microsoft Edge WebView2 Runtime，Windows 11 已自带。",
        ),
        _ => (
            "Polymine couldn't start: {error}",
            "Polymine needs the Microsoft Edge WebView2 Runtime, which Windows 11 includes.",
        ),
    };
    StartupWords { failed, webview2 }
}

/// The system's language as a BCP 47 tag, or an empty string where only
/// stderr shows a startup failure.
fn system_language() -> String {
    #[cfg(target_os = "windows")]
    return message_box::locale_name();
    #[cfg(not(target_os = "windows"))]
    String::new()
}

#[cfg(target_os = "windows")]
#[allow(unsafe_code, reason = "showing a message box needs a Win32 call")]
mod message_box {
    use windows::Win32::Globalization::GetUserDefaultLocaleName;
    use windows::Win32::UI::WindowsAndMessaging::{MB_ICONERROR, MB_OK, MessageBoxW};
    use windows::core::HSTRING;

    /// The user's locale, such as `de-DE`, or an empty string when Windows
    /// doesn't say.
    pub fn locale_name() -> String {
        // LOCALE_NAME_MAX_LENGTH, with the terminating null.
        let mut buffer = [0u16; 85];
        // SAFETY: the buffer is writable and its length is passed with it.
        let len = unsafe { GetUserDefaultLocaleName(&mut buffer) };
        let len = usize::try_from(len).unwrap_or(0).saturating_sub(1);
        String::from_utf16_lossy(&buffer[..len.min(buffer.len())])
    }

    pub fn show(message: &str) {
        // SAFETY: both strings outlive the call, and a box with no owner
        // window needs nothing else.
        unsafe {
            MessageBoxW(
                None,
                &HSTRING::from(message),
                &HSTRING::from("Polymine"),
                MB_OK | MB_ICONERROR,
            );
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_language_keeps_the_error_and_names_webview2() {
        for tag in [
            "en-US", "ar-SA", "de-DE", "es-MX", "fa-IR", "fr-FR", "he-IL", "id-ID", "it-IT",
            "ja-JP", "ko-KR", "pl-PL", "pt-BR", "ru-RU", "tr-TR", "uk-UA", "zh-CN", "zh-TW",
        ] {
            let words = startup_words(tag);
            assert_eq!(words.failed.matches("{error}").count(), 1, "{tag}");
            assert!(words.webview2.contains("WebView2"), "{tag}");
        }
    }

    #[test]
    fn picks_the_script_and_falls_back_to_english() {
        assert_eq!(startup_words("zh-TW"), startup_words("zh-Hant-HK"));
        assert_ne!(startup_words("zh-TW"), startup_words("zh-CN"));
        assert_eq!(startup_words("de_AT").failed, startup_words("de-DE").failed);
        assert_eq!(startup_words("nl-NL"), startup_words(""));
        assert!(
            startup_words("")
                .failed
                .starts_with("Polymine couldn't start")
        );
    }
}
