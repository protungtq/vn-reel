// VN Reel — app desktop chỉ để xem video Facebook Reels.
// Tauri 2 (Rust + webview hệ thống), không framework JS.
// Copyright TungTQ — https://so1.asia — giấy phép MIT.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};
use tauri::{
    menu::{CheckMenuItem, CheckMenuItemBuilder, MenuBuilder, MenuItemBuilder, SubmenuBuilder},
    LogicalSize, Manager, PhysicalPosition, Url, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};
use tauri_plugin_opener::OpenerExt;

const APP_NAME: &str = "VN Reel";
const REELS_URL: &str = "https://www.facebook.com/reel/";
const WEBSITE: &str = "https://so1.asia";
const INJECT_JS: &str = include_str!("inject.js");
const DISCLAIMER: &str = "Điều khoản miễn trừ trách nhiệm: VN Reel chỉ là công cụ xem/tải video theo yêu cầu của người dùng, không liên kết với Meta. Người dùng tự tải và tự chịu trách nhiệm về bản quyền nội dung cũng như việc tuân thủ điều khoản của Facebook. Chỉ tải video bạn có quyền tải.";

// Khổ cửa sổ: mặc định NGANG kiểu PC; dọc là tùy chọn qua nút Xoay.
// Khổ dọc thu hẹp được như màn hình điện thoại (min 320px).
const LANDSCAPE: (f64, f64) = (1280.0, 720.0);
const LANDSCAPE_MIN: (f64, f64) = (800.0, 500.0);
const PORTRAIT: (f64, f64) = (420.0, 840.0);
const PORTRAIT_MIN: (f64, f64) = (320.0, 480.0);

/// Cài đặt bền của người dùng — mọi tính năng đều bật/tắt được và nhớ lựa chọn.
#[derive(Clone, Serialize, Deserialize)]
#[serde(default)]
struct Settings {
    always_on_top: bool,
    hide_description: bool,
    auto_next: bool,
    download_disclaimer_accepted: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            always_on_top: false,
            hide_description: false,
            auto_next: false,
            download_disclaimer_accepted: false,
        }
    }
}

static SETTINGS: OnceLock<Mutex<Settings>> = OnceLock::new();
static SETTINGS_PATH: OnceLock<PathBuf> = OnceLock::new();

fn settings() -> Settings {
    SETTINGS
        .get_or_init(|| Mutex::new(Settings::default()))
        .lock()
        .map(|s| s.clone())
        .unwrap_or_default()
}

fn update_settings<F: FnOnce(&mut Settings)>(f: F) -> Settings {
    let cell = SETTINGS.get_or_init(|| Mutex::new(Settings::default()));
    let next = {
        let mut guard = cell.lock().unwrap_or_else(|e| e.into_inner());
        f(&mut guard);
        guard.clone()
    };
    save_settings(&next);
    next
}

fn load_settings(app: &tauri::AppHandle) {
    if let Ok(dir) = app.path().app_config_dir() {
        let path = dir.join("settings.json");
        let loaded = std::fs::read_to_string(&path)
            .ok()
            .and_then(|text| serde_json::from_str::<Settings>(&text).ok())
            .unwrap_or_default();
        let _ = SETTINGS.set(Mutex::new(loaded));
        let _ = SETTINGS_PATH.set(path);
    }
}

fn save_settings(s: &Settings) {
    if let Some(path) = SETTINGS_PATH.get() {
        if let Some(dir) = path.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        if let Ok(text) = serde_json::to_string_pretty(s) {
            let _ = std::fs::write(path, text);
        }
    }
}

fn settings_js(s: &Settings) -> String {
    serde_json::json!({
        "hideDescription": s.hide_description,
        "autoNext": s.auto_next,
    })
    .to_string()
}

fn apply_settings_to_page(window: &WebviewWindow) {
    let _ = window.eval(&format!(
        "window.__vnReelApplySettings && window.__vnReelApplySettings({})",
        settings_js(&settings())
    ));
}

/// Ghim luôn nổi: áp lại sau mọi thao tác cửa sổ (đổi khổ, fullscreen,
/// mất focus...) kẻo trạng thái bị hệ thống/plugin ghi đè rồi lặn xuống.
fn apply_always_on_top(window: &WebviewWindow) {
    let _ = window.set_always_on_top(settings().always_on_top);
}

/// Bật/tắt toàn màn hình thật của cửa sổ Tauri (không phải fullscreen HTML5).
/// Video dọc căn giữa cao hết màn hình nhờ CSS inject (object-fit: contain).
fn toggle_fullscreen(window: &WebviewWindow) {
    let is_full = window.is_fullscreen().unwrap_or(false);
    let _ = window.set_fullscreen(!is_full);
    apply_always_on_top(window);
}

/// Xoay ngang ↔ dọc: đổi khổ cửa sổ, giữ nguyên tâm cửa sổ.
fn toggle_orientation(window: &WebviewWindow) {
    if window.is_fullscreen().unwrap_or(false) {
        let _ = window.set_fullscreen(false);
    }
    let Ok(inner) = window.inner_size() else { return };
    let scale = window.scale_factor().unwrap_or(1.0);
    let landscape_now = inner.width >= inner.height;
    let (target, min) = if landscape_now {
        (PORTRAIT, PORTRAIT_MIN)
    } else {
        (LANDSCAPE, LANDSCAPE_MIN)
    };
    let _ = window.set_min_size(Some(LogicalSize::new(min.0, min.1)));

    if let (Ok(pos), Ok(outer)) = (window.outer_position(), window.outer_size()) {
        let frame_w = outer.width.saturating_sub(inner.width) as f64;
        let frame_h = outer.height.saturating_sub(inner.height) as f64;
        let new_outer_w = target.0 * scale + frame_w;
        let new_outer_h = target.1 * scale + frame_h;
        let center_x = pos.x as f64 + outer.width as f64 / 2.0;
        let center_y = pos.y as f64 + outer.height as f64 / 2.0;
        let _ = window.set_position(PhysicalPosition::new(
            (center_x - new_outer_w / 2.0).round() as i32,
            (center_y - new_outer_h / 2.0).round() as i32,
        ));
    }
    let _ = window.set_size(LogicalSize::new(target.0, target.1));
    apply_always_on_top(window);
}

/// Đường dẫn Facebook được phép ở lại trong app: Reels + đăng nhập/bảo mật.
fn facebook_path_allowed(path: &str) -> bool {
    path.starts_with("/reel")
        || path.starts_with("/login")
        || path.starts_with("/checkpoint")
        || path.starts_with("/two_step_verification")
        || path.starts_with("/recover")
        || path.starts_with("/reg")
        || path == "/"
}

/// Quyết định điều hướng: true = cho đi trong webview.
fn on_navigation(app: &tauri::AppHandle, url: &Url) -> bool {
    match url.scheme() {
        "about" | "blob" | "data" => return true,
        "http" | "https" => {}
        _ => return false,
    }
    let host = url.host_str().unwrap_or("");
    // Nút nổi + phím tắt trong trang gọi về Rust qua điều hướng tới host
    // nội bộ này: bị chặn tại đây, không cấp IPC cho nội dung web từ xa.
    if host == "vn-reel.invalid" {
        match url.path() {
            "/download" => {
                let target = url
                    .query_pairs()
                    .find(|(k, _)| k == "url")
                    .map(|(_, v)| v.into_owned())
                    .unwrap_or_else(|| REELS_URL.to_string());
                request_download(app.clone(), target);
            }
            _ => {
                if let Some(window) = app.get_webview_window("main") {
                    match url.path() {
                        "/rotate" => toggle_orientation(&window),
                        "/fullscreen" => toggle_fullscreen(&window),
                        "/exit-fullscreen" => {
                            if window.is_fullscreen().unwrap_or(false) {
                                let _ = window.set_fullscreen(false);
                                apply_always_on_top(&window);
                            }
                        }
                        _ => {}
                    }
                }
            }
        }
        return false;
    }
    let is_facebook = host == "facebook.com" || host.ends_with(".facebook.com");
    if !is_facebook {
        let _ = app.opener().open_url(url.as_str(), None::<&str>);
        return false;
    }
    if facebook_path_allowed(url.path()) {
        return true;
    }
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.eval(&format!(
            "if (!location.pathname.startsWith('/reel')) location.replace({REELS_URL:?})"
        ));
    }
    false
}

fn toast(app: &tauri::AppHandle, msg: &str) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.eval(&format!(
            "window.__vnReelToast && window.__vnReelToast({})",
            serde_json::Value::String(msg.to_string())
        ));
    }
}

/// Lần đầu bấm tải: hiện điều khoản miễn trừ, đồng ý mới tải và nhớ lựa chọn.
fn request_download(app: tauri::AppHandle, target: String) {
    if settings().download_disclaimer_accepted {
        start_download(app, target);
        return;
    }
    let app2 = app.clone();
    app.dialog()
        .message(format!("{DISCLAIMER}\n\nBạn đồng ý và tiếp tục tải video đang xem?"))
        .title("Tải video — điều khoản")
        .buttons(MessageDialogButtons::OkCancelCustom(
            "Đồng ý tải".to_string(),
            "Hủy".to_string(),
        ))
        .show(move |ok| {
            if ok {
                update_settings(|s| s.download_disclaimer_accepted = true);
                start_download(app2, target);
            }
        });
}

fn start_download(app: tauri::AppHandle, target: String) {
    // Chỉ tải link video Facebook.
    let valid = Url::parse(&target)
        .map(|u| {
            let host = u.host_str().unwrap_or("");
            (host == "facebook.com" || host.ends_with(".facebook.com"))
                && (u.path().starts_with("/reel")
                    || u.path().starts_with("/watch")
                    || u.path().contains("/videos/"))
        })
        .unwrap_or(false);
    if !valid {
        toast(&app, "Không lấy được link video đang xem để tải.");
        return;
    }
    toast(&app, "Đang tải video về thư mục Download…");
    std::thread::spawn(move || {
        let result = download_with_ytdlp(&app, &target);
        match result {
            Ok(()) => toast(&app, "Tải xong! Video nằm trong thư mục Download."),
            Err(e) => toast(&app, &format!("Tải lỗi: {e}")),
        }
    });
}

/// yt-dlp tải lần đầu vào thư mục dữ liệu app (không đóng gói binary vào
/// repo), các lần sau dùng lại. Không lưu cookie/mật khẩu người dùng.
fn ensure_ytdlp(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("bin");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let exe = dir.join("yt-dlp.exe");
    let ready = std::fs::metadata(&exe).map(|m| m.len() > 1_000_000).unwrap_or(false);
    if ready {
        return Ok(exe);
    }
    toast(app, "Lần đầu tải: đang lấy yt-dlp…");
    let url = "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe";
    // curl.exe có sẵn trên Windows 10/11; dự phòng PowerShell.
    let curl_ok = std::process::Command::new("curl.exe")
        .args(["-L", "--fail", "-o"])
        .arg(&exe)
        .arg(url)
        .status()
        .map(|s| s.success())
        .unwrap_or(false);
    if !curl_ok {
        let ps = format!(
            "Invoke-WebRequest -Uri '{url}' -OutFile '{}'",
            exe.display()
        );
        let _ = std::process::Command::new("powershell")
            .args(["-NoProfile", "-Command", &ps])
            .status();
    }
    let ok = std::fs::metadata(&exe).map(|m| m.len() > 1_000_000).unwrap_or(false);
    if ok {
        Ok(exe)
    } else {
        Err("không tải được yt-dlp, kiểm tra mạng rồi thử lại".to_string())
    }
}

fn download_with_ytdlp(app: &tauri::AppHandle, target: &str) -> Result<(), String> {
    let ytdlp = ensure_ytdlp(app)?;
    let downloads = std::env::var_os("USERPROFILE")
        .map(|p| PathBuf::from(p).join("Downloads"))
        .ok_or_else(|| "không tìm thấy thư mục Download".to_string())?;
    // Thử tối đa 2 lần, không gửi cookie (bài học VDM: cookie làm Facebook
    // trả trang không đọc được "Cannot parse data"; video công khai tải
    // không cookie thường được).
    let mut last_err = String::new();
    for _attempt in 0..2 {
        let output = std::process::Command::new(&ytdlp)
            .args([
                "--no-playlist",
                "--no-warnings",
                "-f",
                "best[ext=mp4]/best",
                "-o",
                "%(title).80s [%(id)s].%(ext)s",
                "-P",
            ])
            .arg(&downloads)
            .arg(target)
            .output()
            .map_err(|e| e.to_string())?;
        if output.status.success() {
            return Ok(());
        }
        last_err = String::from_utf8_lossy(&output.stderr)
            .lines()
            .last()
            .unwrap_or("yt-dlp báo lỗi")
            .trim()
            .to_string();
    }
    Err(if last_err.is_empty() {
        "video có thể yêu cầu đăng nhập hoặc không còn công khai".to_string()
    } else {
        last_err
    })
}

struct MenuChecks {
    on_top: CheckMenuItem<tauri::Wry>,
    hide_desc: CheckMenuItem<tauri::Wry>,
    auto_next: CheckMenuItem<tauri::Wry>,
}

fn build_menu(app: &tauri::AppHandle) -> tauri::Result<tauri::menu::Menu<tauri::Wry>> {
    let s = settings();
    let back = MenuItemBuilder::with_id("back", "Quay lại")
        .accelerator("Alt+Left")
        .build(app)?;
    let home = MenuItemBuilder::with_id("home", "Về Reels")
        .accelerator("Alt+Home")
        .build(app)?;
    let reload = MenuItemBuilder::with_id("reload", "Tải lại")
        .accelerator("CmdOrCtrl+R")
        .build(app)?;
    let download = MenuItemBuilder::with_id("download", "Tải video đang xem")
        .accelerator("CmdOrCtrl+S")
        .build(app)?;
    let rotate = MenuItemBuilder::with_id("rotate", "Xoay ngang/dọc")
        .accelerator("CmdOrCtrl+O")
        .build(app)?;
    let fullscreen = MenuItemBuilder::with_id("fullscreen", "Toàn màn hình")
        .accelerator("F11")
        .build(app)?;
    let on_top = CheckMenuItemBuilder::with_id("always-on-top", "Luôn nổi trên cùng")
        .accelerator("CmdOrCtrl+T")
        .checked(s.always_on_top)
        .build(app)?;
    let hide_desc = CheckMenuItemBuilder::with_id("hide-description", "Ẩn mô tả video")
        .accelerator("CmdOrCtrl+D")
        .checked(s.hide_description)
        .build(app)?;
    let auto_next = CheckMenuItemBuilder::with_id("auto-next", "Tự lướt video tiếp theo")
        .accelerator("CmdOrCtrl+Shift+N")
        .checked(s.auto_next)
        .build(app)?;
    let about = MenuItemBuilder::with_id("about", format!("Về {APP_NAME}")).build(app)?;
    let quit = MenuItemBuilder::with_id("quit", "Thoát")
        .accelerator("CmdOrCtrl+Q")
        .build(app)?;

    app.manage(MenuChecks {
        on_top: on_top.clone(),
        hide_desc: hide_desc.clone(),
        auto_next: auto_next.clone(),
    });

    let view = SubmenuBuilder::new(app, "Xem")
        .items(&[
            &back, &home, &reload, &download, &rotate, &fullscreen, &on_top, &hide_desc,
            &auto_next,
        ])
        .build()?;
    let help = SubmenuBuilder::new(app, "Trợ giúp").item(&about).build()?;
    let app_menu = SubmenuBuilder::new(app, APP_NAME).item(&quit).build()?;

    MenuBuilder::new(app)
        .items(&[&app_menu, &view, &help])
        .build()
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
                let _ = window.set_focus();
                apply_always_on_top(&window);
            }
        }))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            load_settings(app.handle());
            let handle = app.handle().clone();
            let nav_handle = handle.clone();
            let init_script = format!(
                "window.__vnReelSettings = {};\n{}",
                settings_js(&settings()),
                INJECT_JS
            );
            let window = WebviewWindowBuilder::new(
                app,
                "main",
                WebviewUrl::External(REELS_URL.parse().expect("URL Reels hợp lệ")),
            )
            .title(APP_NAME)
            // Mặc định ngang kiểu PC. Min để lỏng lúc dựng để window-state
            // khôi phục được khổ dọc hẹp đã nhớ; siết lại ngay sau khi dựng.
            .inner_size(LANDSCAPE.0, LANDSCAPE.1)
            .min_inner_size(PORTRAIT_MIN.0, PORTRAIT_MIN.1)
            .resizable(true)
            .always_on_top(settings().always_on_top)
            .initialization_script(&init_script)
            .on_navigation(move |url| on_navigation(&nav_handle, url))
            .build()?;

            if let Ok(inner) = window.inner_size() {
                let min = if inner.width >= inner.height {
                    LANDSCAPE_MIN
                } else {
                    PORTRAIT_MIN
                };
                let _ = window.set_min_size(Some(LogicalSize::new(min.0, min.1)));
            }
            // Áp lại ghim sau khi window-state khôi phục kích thước/vị trí.
            apply_always_on_top(&window);

            let menu = build_menu(&handle)?;
            app.set_menu(menu)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            // Chuyển sang cửa sổ khác / đổi kích thước / di chuyển đều áp
            // lại ghim để app không lặn xuống khi đang bật Luôn nổi.
            if matches!(
                event,
                WindowEvent::Focused(_)
                    | WindowEvent::Resized(_)
                    | WindowEvent::Moved(_)
                    | WindowEvent::ScaleFactorChanged { .. }
            ) {
                if let Some(webview) = window.app_handle().get_webview_window("main") {
                    apply_always_on_top(&webview);
                }
            }
        })
        .on_menu_event(|app, event| match event.id().as_ref() {
            "back" => {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.eval(&format!(
                        "if (history.length > 1) history.back(); else location.replace({REELS_URL:?})"
                    ));
                }
            }
            "home" => {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.eval(&format!("location.replace({REELS_URL:?})"));
                }
            }
            "reload" => {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.eval("location.reload()");
                }
            }
            "download" => {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.eval(
                        "window.__vnReelDownloadCurrent && window.__vnReelDownloadCurrent()",
                    );
                }
            }
            "always-on-top" => {
                let next = update_settings(|s| s.always_on_top = !s.always_on_top);
                if let Some(checks) = app.try_state::<MenuChecks>() {
                    let _ = checks.on_top.set_checked(next.always_on_top);
                }
                if let Some(window) = app.get_webview_window("main") {
                    apply_always_on_top(&window);
                }
            }
            "hide-description" => {
                let next = update_settings(|s| s.hide_description = !s.hide_description);
                if let Some(checks) = app.try_state::<MenuChecks>() {
                    let _ = checks.hide_desc.set_checked(next.hide_description);
                }
                if let Some(window) = app.get_webview_window("main") {
                    apply_settings_to_page(&window);
                }
            }
            "auto-next" => {
                let next = update_settings(|s| s.auto_next = !s.auto_next);
                if let Some(checks) = app.try_state::<MenuChecks>() {
                    let _ = checks.auto_next.set_checked(next.auto_next);
                }
                if let Some(window) = app.get_webview_window("main") {
                    apply_settings_to_page(&window);
                }
            }
            "rotate" => {
                if let Some(window) = app.get_webview_window("main") {
                    toggle_orientation(&window);
                }
            }
            "fullscreen" => {
                if let Some(window) = app.get_webview_window("main") {
                    toggle_fullscreen(&window);
                }
            }
            "about" => {
                app.dialog()
                    .message(format!(
                        "{APP_NAME} {}\nApp chỉ để xem video Facebook Reels.\n\n{DISCLAIMER}\n\nCopyright TungTQ\n{WEBSITE}",
                        env!("CARGO_PKG_VERSION")
                    ))
                    .title(format!("Về {APP_NAME}"))
                    .show(|_| {});
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .run(tauri::generate_context!())
        .expect("không khởi động được VN Reel");
}
