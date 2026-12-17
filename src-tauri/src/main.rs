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
const DONATE_URL: &str = "https://donate.so1.asia";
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
    playback_rate: f64,
    hide_actions: bool,
    volume: f64,
    /// Thư mục lưu video/khung hình do người dùng chọn; None = mặc định
    /// (Download cho video, Pictures cho khung hình).
    save_dir: Option<String>,
    /// Hiện nút mời cafe 🎁 góc dưới trái; mặc định hiện.
    show_donate: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            always_on_top: false,
            hide_description: false,
            auto_next: false,
            download_disclaimer_accepted: false,
            playback_rate: 1.0,
            hide_actions: false,
            volume: 1.0,
            save_dir: None,
            show_donate: true,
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
        "playbackRate": s.playback_rate,
        "hideActions": s.hide_actions,
        "volume": s.volume,
        "showDonate": s.show_donate,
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

/// Toàn màn hình thật: ẩn HẾT thanh tiêu đề + thanh menu, chỉ còn
/// video (bố dặn 17/12). Thoát thì hiện lại cả hai.
fn set_fullscreen_mode(window: &WebviewWindow, full: bool) {
    if full {
        let _ = window.hide_menu();
        let _ = window.set_decorations(false);
        let _ = window.set_fullscreen(true);
        if let Some(app) = window.app_handle().get_webview_window("main") {
            let _ = app.eval(
                "window.__vnReelToast && window.__vnReelToast('Toàn màn hình — F11 hoặc Esc để thoát')",
            );
        }
    } else {
        let _ = window.set_fullscreen(false);
        let _ = window.set_decorations(true);
        let _ = window.show_menu();
    }
    apply_always_on_top(window);
}

/// Bật/tắt toàn màn hình (nút ⛶, phím F/F11, menu Xem dùng chung).
/// Video dọc căn giữa cao hết màn hình nhờ CSS inject (object-fit: contain).
fn toggle_fullscreen(window: &WebviewWindow) {
    let is_full = window.is_fullscreen().unwrap_or(false);
    set_fullscreen_mode(window, !is_full);
}

/// Xoay ngang ↔ dọc: đổi khổ cửa sổ, giữ nguyên tâm cửa sổ.
fn toggle_orientation(window: &WebviewWindow) {
    if window.is_fullscreen().unwrap_or(false) {
        set_fullscreen_mode(window, false);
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
                // inject.js (cơ chế Facebook Media Downloader) đã resolve
                // URL media HD/fallback trong trang, gửi về đây kèm tên file.
                let mut media_url = String::new();
                let mut filename = String::new();
                for (k, v) in url.query_pairs() {
                    match k.as_ref() {
                        "url" => media_url = v.into_owned(),
                        "name" => filename = v.into_owned(),
                        _ => {}
                    }
                }
                request_download(app.clone(), media_url, filename);
            }
            "/speed" => {
                // Phím < > trong trang đổi tốc độ: lưu lại + đồng bộ dấu
                // tích menu con Tốc độ phát.
                for (k, v) in url.query_pairs() {
                    if k.as_ref() == "rate" {
                        if let Ok(rate) = v.parse::<f64>() {
                            let rate = rate.clamp(0.25, 3.0);
                            update_settings(|s| s.playback_rate = rate);
                            sync_speed_checks(app, rate);
                        }
                    }
                }
            }
            "/volume" => {
                for (k, v) in url.query_pairs() {
                    if k.as_ref() == "value" {
                        if let Ok(vol) = v.parse::<f64>() {
                            let vol = vol.clamp(0.0, 1.0);
                            update_settings(|s| s.volume = vol);
                        }
                    }
                }
            }
            "/capture-chunk" => {
                // Khung hình PNG gửi từng đoạn base64 từ inject.
                let (mut id, mut idx, mut total, mut data) =
                    (String::new(), None, None, String::new());
                for (k, v) in url.query_pairs() {
                    match k.as_ref() {
                        "id" => id = v.into_owned(),
                        "i" => idx = v.parse::<usize>().ok(),
                        "n" => total = v.parse::<usize>().ok(),
                        "data" => data = v.into_owned(),
                        _ => {}
                    }
                }
                if let (Some(i), Some(n)) = (idx, total) {
                    handle_capture_chunk(app, &id, i, n, data);
                }
            }
            "/donate" => {
                // Nút mời cafe 🎁: mở donate.so1.asia bằng trình duyệt
                // mặc định. URL cố định phía Rust, trang web không
                // truyền được địa chỉ tùy ý qua cầu nối này.
                let _ = app.opener().open_url(DONATE_URL, None::<&str>);
            }
            "/copy" => {
                // Dự phòng khi clipboard API trong trang bị chặn: Rust
                // copy link reel qua clip.exe của Windows.
                for (k, v) in url.query_pairs() {
                    if k.as_ref() == "text" {
                        copy_link_to_clipboard(app, &v);
                    }
                }
            }
            _ => {
                if let Some(window) = app.get_webview_window("main") {
                    match url.path() {
                        "/rotate" => toggle_orientation(&window),
                        "/fullscreen" => toggle_fullscreen(&window),
                        "/exit-fullscreen" => {
                            if window.is_fullscreen().unwrap_or(false) {
                                set_fullscreen_mode(&window, false);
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

/// Chạy tiến trình phụ (curl.exe/PowerShell/clip.exe) mà KHÔNG hiện cửa
/// sổ console đen nhấp nháy — bố test 0.2.1 thấy cmd hiện rồi tự tắt
/// rất phiền. CREATE_NO_WINDOW trên Windows; nền tảng khác chạy thường.
fn hidden_command(program: &str) -> std::process::Command {
    let mut cmd = std::process::Command::new(program);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

/// Thư mục lưu video: thư mục người dùng đã chọn (nếu còn tồn tại/tạo
/// được), không thì thư mục Download mặc định.
fn video_save_dir(app: &tauri::AppHandle) -> Option<PathBuf> {
    if let Some(dir) = settings().save_dir {
        let path = PathBuf::from(dir);
        if std::fs::create_dir_all(&path).is_ok() {
            return Some(path);
        }
    }
    app.path()
        .download_dir()
        .ok()
        .or_else(|| std::env::var_os("USERPROFILE").map(|p| PathBuf::from(p).join("Downloads")))
}

/// Thư mục lưu khung hình: thư mục người dùng đã chọn, không thì Pictures
/// (không có thì Download) như cũ.
fn capture_save_dir(app: &tauri::AppHandle) -> Option<PathBuf> {
    if let Some(dir) = settings().save_dir {
        let path = PathBuf::from(dir);
        if std::fs::create_dir_all(&path).is_ok() {
            return Some(path);
        }
    }
    app.path()
        .picture_dir()
        .ok()
        .or_else(|| app.path().download_dir().ok())
}

/// Nhãn thư mục lưu hiện tại để hiện trong About/toast.
fn save_dir_label(app: &tauri::AppHandle) -> String {
    match settings().save_dir {
        Some(dir) => dir,
        None => video_save_dir(app)
            .map(|p| format!("{} (mặc định)", p.display()))
            .unwrap_or_else(|| "Download (mặc định)".to_string()),
    }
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
fn request_download(app: tauri::AppHandle, media_url: String, filename: String) {
    if settings().download_disclaimer_accepted {
        start_download(app, media_url, filename);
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
                start_download(app2, media_url, filename);
            } else {
                download_result(&app2, "cancelled");
            }
        });
}

/// Báo kết quả tải về nút trên video (success/error/idle khi hủy).
fn download_result(app: &tauri::AppHandle, status: &str) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.eval(&format!(
            "window.__vnReelDownloadResult && window.__vnReelDownloadResult({})",
            serde_json::Value::String(status.to_string())
        ));
    }
}

fn start_download(app: tauri::AppHandle, media_url: String, filename: String) {
    // Chỉ tải URL media của Facebook (fbcdn / facebook.com) do inject
    // resolve từ GraphQL HD hoặc player — không tải URL tùy ý.
    let valid = Url::parse(&media_url)
        .map(|u| {
            let host = u.host_str().unwrap_or("");
            u.scheme() == "https"
                && (host == "fbcdn.net"
                    || host.ends_with(".fbcdn.net")
                    || host == "facebook.com"
                    || host.ends_with(".facebook.com"))
        })
        .unwrap_or(false);
    if !valid {
        toast(&app, "Không lấy được URL media của video để tải.");
        download_result(&app, "error");
        return;
    }
    toast(&app, "Đang tải video…");
    std::thread::spawn(move || {
        match download_media_file(&app, &media_url, &filename) {
            Ok(name) => {
                toast(&app, &format!("Tải xong: {name}"));
                download_result(&app, "ok");
            }
            Err(e) => {
                toast(&app, &format!("Tải lỗi: {e}"));
                download_result(&app, "error");
            }
        }
    });
}

/// Sanitize tên file như userscript gốc + chặn path traversal.
fn sanitize_filename(name: &str) -> String {
    let base = name.rsplit(['/', '\\']).next().unwrap_or("facebook-video.mp4");
    let cleaned: String = base
        .chars()
        .map(|c| {
            if matches!(c, '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|') {
                '_'
            } else {
                c
            }
        })
        .collect();
    let cleaned = cleaned.split_whitespace().collect::<Vec<_>>().join(" ");
    let cleaned = cleaned.trim().trim_matches('.').to_string();
    let mut name = if cleaned.is_empty() {
        "facebook-video.mp4".to_string()
    } else {
        cleaned.chars().take(180).collect()
    };
    if !name.to_lowercase().ends_with(".mp4") {
        name.push_str(".mp4");
    }
    name
}

/// Tải thẳng file media về thư mục lưu đã chọn bằng curl.exe có sẵn trên
/// Windows 10/11 (dự phòng PowerShell). Không dùng yt-dlp, không lưu
/// cookie/mật khẩu — URL media đã được inject lấy bằng phiên đăng nhập
/// sẵn trong app (Facebook Media Downloader của TungLV).
fn download_media_file(
    app: &tauri::AppHandle,
    media_url: &str,
    filename: &str,
) -> Result<String, String> {
    let downloads = video_save_dir(app)
        .ok_or_else(|| "không tìm thấy thư mục lưu video".to_string())?;
    std::fs::create_dir_all(&downloads).map_err(|e| e.to_string())?;

    let filename = sanitize_filename(filename);
    let stem = filename.trim_end_matches(".mp4").to_string();
    let mut dest = downloads.join(&filename);
    let mut n = 1;
    while dest.exists() {
        dest = downloads.join(format!("{stem} ({n}).mp4"));
        n += 1;
    }
    let part = dest.with_extension("mp4.part");

    let curl_ok = hidden_command("curl.exe")
        .args(["-L", "--fail", "--silent", "--show-error", "-o"])
        .arg(&part)
        .arg(media_url)
        .status()
        .map(|s| s.success())
        .unwrap_or(false);
    if !curl_ok {
        let _ = std::fs::remove_file(&part);
        let ps = format!(
            "Invoke-WebRequest -Uri '{}' -OutFile '{}'",
            media_url.replace('\'', "''"),
            part.display().to_string().replace('\'', "''")
        );
        let ps_ok = hidden_command("powershell")
            .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &ps])
            .status()
            .map(|s| s.success())
            .unwrap_or(false);
        if !ps_ok {
            let _ = std::fs::remove_file(&part);
            return Err("không tải được file media, kiểm tra mạng rồi thử lại".to_string());
        }
    }
    let size = std::fs::metadata(&part).map(|m| m.len()).unwrap_or(0);
    if size == 0 {
        let _ = std::fs::remove_file(&part);
        return Err("file tải về rỗng, thử lại sau".to_string());
    }
    std::fs::rename(&part, &dest).map_err(|e| e.to_string())?;
    Ok(dest
        .file_name()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or(filename))
}

/// Đồng bộ dấu tích menu con Tốc độ phát theo tốc độ hiện tại.
fn sync_speed_checks(app: &tauri::AppHandle, rate: f64) {
    if let Some(checks) = app.try_state::<MenuChecks>() {
        for (value, item) in &checks.speed {
            let _ = item.set_checked((value - rate).abs() < 0.01);
        }
    }
}

/// Copy link reel qua clip.exe (Windows). Chỉ nhận link Facebook để
/// trang web không lạm dụng cầu nối ghi clipboard tùy ý.
fn copy_link_to_clipboard(app: &tauri::AppHandle, text: &str) {
    let valid = text.starts_with("https://www.facebook.com/")
        || text.starts_with("https://facebook.com/");
    if !valid {
        toast(app, "Link không hợp lệ, chưa copy được.");
        return;
    }
    use std::io::Write;
    let ok = hidden_command("clip.exe")
        .stdin(std::process::Stdio::piped())
        .spawn()
        .and_then(|mut child| {
            // Đóng stdin (take + drop) trước khi wait, kẻo clip.exe chờ
            // EOF mãi và treo app.
            if let Some(mut stdin) = child.stdin.take() {
                let _ = stdin.write_all(text.as_bytes());
            }
            child.wait()
        })
        .map(|s| s.success())
        .unwrap_or(false);
    if ok {
        toast(app, "Đã copy link reel.");
    } else {
        toast(app, "Chưa copy được link, thử lại sau.");
    }
}

struct CaptureBuf {
    total: usize,
    chunks: std::collections::HashMap<usize, String>,
}

static CAPTURES: OnceLock<Mutex<std::collections::HashMap<String, CaptureBuf>>> = OnceLock::new();

/// Nhận từng đoạn base64 của khung hình PNG từ inject, đủ đoạn thì
/// ghép, giải mã, kiểm tra chữ ký PNG rồi lưu vào thư mục lưu đã
/// chọn (mặc định Pictures, không có thì Download). Giới hạn số đoạn/kích thước chống lạm dụng.
fn handle_capture_chunk(app: &tauri::AppHandle, id: &str, idx: usize, total: usize, data: String) {
    if id.is_empty()
        || id.len() > 32
        || !id.chars().all(|c| c.is_ascii_alphanumeric())
        || total == 0
        || total > 400
        || idx >= total
        || data.len() > 40_000
    {
        return;
    }
    let cell = CAPTURES.get_or_init(|| Mutex::new(std::collections::HashMap::new()));
    let complete = {
        let mut guard = cell.lock().unwrap_or_else(|e| e.into_inner());
        if guard.len() > 4 {
            guard.retain(|k, _| k == id);
        }
        let buf = guard.entry(id.to_string()).or_insert_with(|| CaptureBuf {
            total,
            chunks: std::collections::HashMap::new(),
        });
        if buf.total != total {
            return;
        }
        buf.chunks.insert(idx, data);
        if buf.chunks.len() == total {
            let mut joined = String::new();
            for i in 0..total {
                match buf.chunks.get(&i) {
                    Some(part) => joined.push_str(part),
                    None => return,
                }
            }
            guard.remove(id);
            Some(joined)
        } else {
            None
        }
    };
    let Some(b64) = complete else { return };
    match decode_base64(&b64) {
        Some(bytes) if bytes.starts_with(&[0x89, b'P', b'N', b'G']) => {
            match save_capture(app, &bytes) {
                Ok(name) => toast(app, &format!("Đã lưu khung hình: {name}")),
                Err(e) => toast(app, &format!("Lưu khung hình lỗi: {e}")),
            }
        }
        _ => toast(app, "Khung hình chụp được không hợp lệ, thử lại sau."),
    }
}

fn save_capture(app: &tauri::AppHandle, bytes: &[u8]) -> Result<String, String> {
    let dir = capture_save_dir(app)
        .ok_or_else(|| "không tìm thấy thư mục lưu khung hình".to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let stem = format!("vn-reel-frame-{secs}");
    let mut dest = dir.join(format!("{stem}.png"));
    let mut n = 1;
    while dest.exists() {
        dest = dir.join(format!("{stem} ({n}).png"));
        n += 1;
    }
    std::fs::write(&dest, bytes).map_err(|e| e.to_string())?;
    Ok(dest
        .file_name()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or_else(|| format!("{stem}.png")))
}

/// Giải mã base64 chuẩn (không thêm dependency chỉ cho việc này).
fn decode_base64(input: &str) -> Option<Vec<u8>> {
    fn val(c: u8) -> Option<u32> {
        match c {
            b'A'..=b'Z' => Some((c - b'A') as u32),
            b'a'..=b'z' => Some((c - b'a' + 26) as u32),
            b'0'..=b'9' => Some((c - b'0' + 52) as u32),
            b'+' => Some(62),
            b'/' => Some(63),
            _ => None,
        }
    }
    let bytes: Vec<u8> = input.bytes().filter(|b| !b.is_ascii_whitespace()).collect();
    if bytes.is_empty() || bytes.len() % 4 != 0 {
        return None;
    }
    let mut out = Vec::with_capacity(bytes.len() / 4 * 3);
    for quad in bytes.chunks(4) {
        let pad = quad.iter().filter(|&&c| c == b'=').count();
        if pad > 2 {
            return None;
        }
        let mut acc: u32 = 0;
        for (i, &c) in quad.iter().enumerate() {
            let v = if c == b'=' { 0 } else { val(c)? };
            acc |= v << (18 - 6 * i);
        }
        out.push((acc >> 16) as u8);
        if pad < 2 {
            out.push((acc >> 8) as u8);
        }
        if pad < 1 {
            out.push(acc as u8);
        }
    }
    Some(out)
}

struct MenuChecks {
    on_top: CheckMenuItem<tauri::Wry>,
    hide_desc: CheckMenuItem<tauri::Wry>,
    auto_next: CheckMenuItem<tauri::Wry>,
    hide_actions: CheckMenuItem<tauri::Wry>,
    show_donate: CheckMenuItem<tauri::Wry>,
    speed: Vec<(f64, CheckMenuItem<tauri::Wry>)>,
}

fn build_menu(app: &tauri::AppHandle) -> tauri::Result<tauri::menu::Menu<tauri::Wry>> {
    let s = settings();
    let back = MenuItemBuilder::with_id("back", "Quay lại")
        .accelerator("Alt+Left")
        .build(app)?;
    let home = MenuItemBuilder::with_id("home", "Về Reels (làm mới)")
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
    let hide_actions = CheckMenuItemBuilder::with_id("hide-actions", "Ẩn nút tương tác")
        .accelerator("CmdOrCtrl+Shift+H")
        .checked(s.hide_actions)
        .build(app)?;
    let show_donate = CheckMenuItemBuilder::with_id("show-donate", "Hiện nút mời cafe")
        .checked(s.show_donate)
        .build(app)?;
    let capture = MenuItemBuilder::with_id("capture-frame", "Chụp khung hình")
        .accelerator("CmdOrCtrl+Shift+S")
        .build(app)?;
    let save_dir = MenuItemBuilder::with_id("save-dir", "Thư mục lưu video…").build(app)?;
    let copy_link = MenuItemBuilder::with_id("copy-link", "Copy link reel đang xem")
        .accelerator("CmdOrCtrl+Shift+C")
        .build(app)?;
    // Menu con Tốc độ phát: dấu tích theo tốc độ đã nhớ.
    let mut speed_items: Vec<(f64, CheckMenuItem<tauri::Wry>)> = Vec::new();
    for rate in [0.5_f64, 0.75, 1.0, 1.25, 1.5, 2.0] {
        let item = CheckMenuItemBuilder::with_id(
            format!("speed-{}", (rate * 100.0) as i32),
            format!("{rate}×"),
        )
        .checked((s.playback_rate - rate).abs() < 0.01)
        .build(app)?;
        speed_items.push((rate, item));
    }
    let speed_refs: Vec<&dyn tauri::menu::IsMenuItem<tauri::Wry>> = speed_items
        .iter()
        .map(|(_, item)| item as &dyn tauri::menu::IsMenuItem<tauri::Wry>)
        .collect();
    let speed_menu = SubmenuBuilder::new(app, "Tốc độ phát")
        .items(&speed_refs)
        .build()?;
    let about = MenuItemBuilder::with_id("about", format!("Về {APP_NAME}")).build(app)?;
    let quit = MenuItemBuilder::with_id("quit", "Thoát")
        .accelerator("CmdOrCtrl+Q")
        .build(app)?;

    app.manage(MenuChecks {
        on_top: on_top.clone(),
        hide_desc: hide_desc.clone(),
        auto_next: auto_next.clone(),
        hide_actions: hide_actions.clone(),
        show_donate: show_donate.clone(),
        speed: speed_items,
    });

    let view = SubmenuBuilder::new(app, "Xem")
        .items(&[
            &back,
            &home,
            &reload,
            &download,
            &save_dir,
            &capture,
            &copy_link,
            &rotate,
            &fullscreen,
            &speed_menu,
            &on_top,
            &hide_desc,
            &hide_actions,
            &auto_next,
            &show_donate,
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
            if window.is_fullscreen().unwrap_or(false) {
                let _ = window.hide_menu();
                let _ = window.set_decorations(false);
            }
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
                // Về Reels = reset sạch cửa sổ: tải document mới về /reel/
                // (query mốc thời gian ép tải lại, không điều hướng SPA),
                // giữ đăng nhập + settings. Inject chưa kịp chạy thì
                // fallback điều hướng thẳng cùng cơ chế.
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.eval(
                        "if (window.__vnReelGoHome) window.__vnReelGoHome(); \
                         else location.replace('https://www.facebook.com/reel/?vn_reel_reset=' + Date.now())",
                    );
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
            "hide-actions" => {
                let next = update_settings(|s| s.hide_actions = !s.hide_actions);
                if let Some(checks) = app.try_state::<MenuChecks>() {
                    let _ = checks.hide_actions.set_checked(next.hide_actions);
                }
                if let Some(window) = app.get_webview_window("main") {
                    apply_settings_to_page(&window);
                }
            }
            "show-donate" => {
                let next = update_settings(|s| s.show_donate = !s.show_donate);
                if let Some(checks) = app.try_state::<MenuChecks>() {
                    let _ = checks.show_donate.set_checked(next.show_donate);
                }
                if let Some(window) = app.get_webview_window("main") {
                    apply_settings_to_page(&window);
                }
            }
            "save-dir" => {
                // Chọn thư mục lưu video/khung hình cá nhân hóa; nhớ
                // lựa chọn trong settings, toast báo thư mục mới.
                let app2 = app.clone();
                let mut builder = app
                    .dialog()
                    .file()
                    .set_title("Chọn thư mục lưu video");
                if let Some(current) = video_save_dir(app) {
                    builder = builder.set_directory(current);
                }
                builder.pick_folder(move |folder| {
                    if let Some(path) = folder.and_then(|f| f.into_path().ok()) {
                        let label = path.display().to_string();
                        update_settings(|s| s.save_dir = Some(label.clone()));
                        toast(&app2, &format!("Thư mục lưu video: {label}"));
                    }
                });
            }
            "capture-frame" => {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.eval(
                        "window.__vnReelCaptureFrame && window.__vnReelCaptureFrame()",
                    );
                }
            }
            "copy-link" => {
                if let Some(window) = app.get_webview_window("main") {
                    let _ =
                        window.eval("window.__vnReelCopyLink && window.__vnReelCopyLink()");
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
                        "{APP_NAME} {}\nApp chỉ để xem video Facebook Reels.\nCơ chế tải video: Facebook Media Downloader của TungLV.\nThư mục lưu video: {}\n\nPhím tắt: ↑/↓ chuyển video · Ctrl+↑/Ctrl+↓ âm lượng · < > tốc độ phát · M tắt tiếng · F/F11 toàn màn hình · Ctrl+O xoay ngang/dọc · Ctrl+T luôn nổi · Ctrl+D ẩn mô tả · Ctrl+Shift+H ẩn nút tương tác · Ctrl+Shift+N tự lướt · Ctrl+S tải video · Ctrl+Shift+S chụp khung hình · Ctrl+Shift+C copy link reel.\nNút 🎁 góc dưới trái: mời tác giả ly cafe ({DONATE_URL}), bật/tắt ở menu Xem.\n\n{DISCLAIMER}\n\nCopyright TungTQ\n{WEBSITE}",
                        env!("CARGO_PKG_VERSION"),
                        save_dir_label(app)
                    ))
                    .title(format!("Về {APP_NAME}"))
                    .show(|_| {});
            }
            "quit" => app.exit(0),
            other => {
                if let Some(raw) = other.strip_prefix("speed-") {
                    if let Ok(percent) = raw.parse::<f64>() {
                        let rate = (percent / 100.0).clamp(0.25, 3.0);
                        update_settings(|s| s.playback_rate = rate);
                        sync_speed_checks(app, rate);
                        if let Some(window) = app.get_webview_window("main") {
                            apply_settings_to_page(&window);
                            toast(app, &format!("Tốc độ phát: {rate}×"));
                        }
                    }
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("không khởi động được VN Reel");
}
