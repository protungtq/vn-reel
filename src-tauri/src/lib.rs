// VN Reel — app chỉ để xem video Facebook Reels (Windows + Android thử nghiệm).
// Tauri 2 (Rust + webview hệ thống), không framework JS.
// Copyright TungTQ — https://so1.asia — giấy phép MIT.

use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};
#[cfg(desktop)]
use tauri::menu::{
    CheckMenuItem, CheckMenuItemBuilder, MenuBuilder, MenuItemBuilder, SubmenuBuilder,
};
#[cfg(desktop)]
use tauri::{LogicalSize, PhysicalPosition};
use tauri::{Manager, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};
use tauri_plugin_opener::OpenerExt;

const APP_NAME: &str = "VN Reel";
// Android mở thẳng giao diện touch/mobile (khảo sát thật 17/12: feed
// dọc toàn màn hình, header phủ đầu video, không thanh điều hướng dưới
// ở route reel); desktop giữ www như cũ.
#[cfg(mobile)]
const REELS_URL: &str = "https://touch.facebook.com/reel/";
#[cfg(not(mobile))]
const REELS_URL: &str = "https://www.facebook.com/reel/";
const WEBSITE: &str = "https://so1.asia";
const DONATE_URL: &str = "https://donate.so1.asia";
// Trang lỗi thân thiện khi WebView không kết nối được Facebook
// ("refused to connect" bố báo 17/12 trong khi Edge/Chrome vào bình
// thường): nút Thử lại + Xóa cache gọi về Rust qua host nội bộ.
const ERROR_PAGE: &str = "data:text/html;charset=utf-8,%3Cbody style='font-family:Segoe UI,sans-serif;background:%23111827;color:%23f9fafb;display:flex;align-items:center;justify-content:center;height:100vh;margin:0'%3E%3Cdiv style='text-align:center;max-width:420px;padding:24px'%3E%3Ch2%3EChưa kết nối được Facebook%3C/h2%3E%3Cp style='color:%23d1d5db;line-height:1.6'%3EMạng hoặc bộ nhớ đệm của app đang có vấn đề. Bố thử lại, hoặc xóa cache rồi tải lại nhé. Đăng nhập vẫn được giữ nguyên.%3C/p%3E%3Cp%3E%3Ca href='https://vn-reel.invalid/retry' style='background:%23dc2626;color:white;padding:10px 22px;border-radius:8px;text-decoration:none;font-weight:600'%3EThử lại%3C/a%3E %3Ca href='https://vn-reel.invalid/clear-cache' style='background:%23374151;color:white;padding:10px 22px;border-radius:8px;text-decoration:none;font-weight:600'%3EXóa cache%3C/a%3E%3C/p%3E%3C/div%3E%3C/body%3E";
/// Đã tự thử lại 1 lần cho lượt lỗi hiện tại chưa (reset khi tải
/// Facebook thành công).
static AUTO_RETRIED: std::sync::atomic::AtomicBool =
    std::sync::atomic::AtomicBool::new(false);
/// Đích đăng nhập mobile: www.facebook.com (m.facebook.com vào được login
/// mà pathname đứng /reel/ trên máy bố 17/12 — nghi Facebook nảy
/// nhưng kích hoạt checkpoint/captcha khung trắng login5; www đỡ gắt hơn, guard vẫn ân hạn 60 giây).
const LOGIN_URL: &str = "https://www.facebook.com/login/?next=%2Freel%2F";
/// Ân hạn sau khi bấm Đăng nhập (epoch giây): chuỗi chuyển hướng của
/// Facebook có thể qua đường trung gian ngoài whitelist (/home.php,
/// /l.php...) — guard native chặn + kéo về Reels ngay là login chết
/// trông như không bấm được. Trong 60 giây này cho qua mọi đường
/// facebook.com.
static LOGIN_GRACE_UNTIL: std::sync::atomic::AtomicU64 =
    std::sync::atomic::AtomicU64::new(0);
/// Chuỗi host+path điều hướng gần nhất, đẩy xuống stamp chẩn đoán để
/// biết có vào /login rồi nảy về không (login5).
static NAV_LOG: OnceLock<Mutex<Vec<String>>> = OnceLock::new();
fn nav_log_push(app: &tauri::AppHandle, entry: String) {
    let log = NAV_LOG.get_or_init(|| Mutex::new(Vec::new()));
    let joined = {
        let mut v = log.lock().unwrap();
        if v.last() != Some(&entry) { v.push(entry); }
        if v.len() > 8 { let excess = v.len() - 8; v.drain(..excess); }
        v.join(" → ")
    };
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.eval(&format!(
            "window.__vnReelNavLog = {joined:?};"
        ));
    }
}
fn login_grace_active() -> bool {
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs()).unwrap_or(0);
    now < LOGIN_GRACE_UNTIL.load(std::sync::atomic::Ordering::SeqCst)
}
const INJECT_JS: &str = include_str!("inject.js");
// inject.js cần biết chắc nền tảng: mobile tắt CSS giãn khung desktop
// (áp lên feed Facebook mobile làm vỡ layout), desktop giữ nguyên.
#[cfg(mobile)]
const PLATFORM: &str = "mobile";
#[cfg(not(mobile))]
const PLATFORM: &str = "desktop";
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
    /// Mobile: ẩn caption/tác giả đáy video. None = chưa từng chọn,
    /// mặc định BẬT ẩn cho sạch (bố dặn 17/12); Some = lựa chọn đã lưu.
    /// Tách khỏi hide_description của desktop để mặc định hai nền
    /// tảng khác nhau và máy đã có settings.json cũ vẫn nhận mặc định.
    mobile_hide_caption: Option<bool>,
    /// Mobile: ẩn cột Thích/Bình luận/Chia sẻ/Lựa chọn khác.
    /// None = mặc định BẬT ẩn, Some = lựa chọn đã lưu.
    mobile_hide_actions: Option<bool>,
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
            mobile_hide_caption: None,
            mobile_hide_actions: None,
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


/// Video đã đánh dấu để xem lại — lưu bền trong bookmarks.json ở thư
/// mục dữ liệu app (cạnh settings.json), mang sang máy khác/bản
/// mobile sau này bằng Xuất/Nhập danh sách ở menu Xem.
#[derive(Clone, Serialize, Deserialize)]
#[serde(default)]
struct Bookmark {
    url: String,
    title: String,
    /// Thời gian lưu, giây từ Unix epoch.
    saved_at: u64,
}

impl Default for Bookmark {
    fn default() -> Self {
        Bookmark { url: String::new(), title: String::new(), saved_at: 0 }
    }
}

static BOOKMARKS: OnceLock<Mutex<Vec<Bookmark>>> = OnceLock::new();
static BOOKMARKS_PATH: OnceLock<PathBuf> = OnceLock::new();

fn bookmarks() -> Vec<Bookmark> {
    BOOKMARKS
        .get_or_init(|| Mutex::new(Vec::new()))
        .lock()
        .map(|b| b.clone())
        .unwrap_or_default()
}

fn load_bookmarks(app: &tauri::AppHandle) {
    if let Ok(dir) = app.path().app_config_dir() {
        let path = dir.join("bookmarks.json");
        let loaded = std::fs::read_to_string(&path)
            .ok()
            .and_then(|text| serde_json::from_str::<Vec<Bookmark>>(&text).ok())
            .unwrap_or_default();
        let _ = BOOKMARKS.set(Mutex::new(loaded));
        let _ = BOOKMARKS_PATH.set(path);
    }
}

fn save_bookmarks(list: &[Bookmark]) {
    if let Some(path) = BOOKMARKS_PATH.get() {
        if let Some(dir) = path.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        if let Ok(text) = serde_json::to_string_pretty(list) {
            let _ = std::fs::write(path, text);
        }
    }
}

fn update_bookmarks<F: FnOnce(&mut Vec<Bookmark>)>(f: F) -> Vec<Bookmark> {
    let cell = BOOKMARKS.get_or_init(|| Mutex::new(Vec::new()));
    let next = {
        let mut guard = cell.lock().unwrap_or_else(|e| e.into_inner());
        f(&mut guard);
        guard.clone()
    };
    save_bookmarks(&next);
    next
}

fn now_secs() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// Chỉ nhận link reel Facebook và chuẩn hóa về
/// https://www.facebook.com/reel/<id>/ — trang web/file nhập không
/// nhét được link tùy ý vào danh sách.
fn normalize_reel_url(raw: &str) -> Option<String> {
    let url = Url::parse(raw.trim()).ok()?;
    if url.scheme() != "https" && url.scheme() != "http" {
        return None;
    }
    let host = url.host_str().unwrap_or("");
    if host != "facebook.com" && !host.ends_with(".facebook.com") {
        return None;
    }
    let mut parts = url.path().split('/').filter(|p| !p.is_empty());
    if parts.next()? != "reel" {
        return None;
    }
    let id = parts.next()?;
    if id.is_empty() || !id.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    Some(format!("https://www.facebook.com/reel/{id}/"))
}

/// Đẩy danh sách (mới lưu trước) vào panel trong trang.
fn push_bookmarks_to_page(app: &tauri::AppHandle) {
    let mut list = bookmarks();
    list.sort_by(|a, b| b.saved_at.cmp(&a.saved_at));
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.eval(&format!(
            "window.__vnReelShowBookmarks && window.__vnReelShowBookmarks({})",
            serde_json::to_string(&list).unwrap_or_else(|_| "[]".to_string())
        ));
    }
}

fn add_bookmark(app: &tauri::AppHandle, raw_url: &str, title: &str) {
    let Some(url) = normalize_reel_url(raw_url) else {
        toast(app, "Link video không hợp lệ, chưa đánh dấu được.");
        return;
    };
    let title: String = title
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .take(160)
        .collect();
    let mut existed = false;
    update_bookmarks(|list| {
        if list.iter().any(|b| b.url == url) {
            existed = true;
        } else {
            list.push(Bookmark { url, title, saved_at: now_secs() });
        }
    });
    if existed {
        toast(app, "Video này đã được đánh dấu rồi ⭐");
    } else {
        toast(app, "Đã đánh dấu video ⭐ — xem lại ở menu Xem → Video đã đánh dấu…");
    }
}

fn remove_bookmark(app: &tauri::AppHandle, raw_url: &str) {
    let Some(url) = normalize_reel_url(raw_url) else { return };
    update_bookmarks(|list| list.retain(|b| b.url != url));
    push_bookmarks_to_page(app);
    toast(app, "Đã xóa khỏi danh sách đánh dấu.");
}

fn clear_bookmarks(app: &tauri::AppHandle) {
    if bookmarks().is_empty() {
        push_bookmarks_to_page(app);
        return;
    }
    let app2 = app.clone();
    app.dialog()
        .message("Xóa tất cả video đã đánh dấu? Hành động này không hoàn lại được.")
        .title("Xóa tất cả đánh dấu")
        .buttons(MessageDialogButtons::OkCancelCustom(
            "Xóa tất cả".to_string(),
            "Hủy".to_string(),
        ))
        .show(move |ok| {
            if ok {
                update_bookmarks(|list| list.clear());
                push_bookmarks_to_page(&app2);
                toast(&app2, "Đã xóa tất cả video đã đánh dấu.");
            }
        });
}

fn html_escape(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

/// Xuất danh sách: file .html theo chuẩn Netscape Bookmark (mở/import
/// được vào trình duyệt), còn lại JSON của VN Reel.
fn export_bookmarks(app: &tauri::AppHandle) {
    let list = bookmarks();
    if list.is_empty() {
        toast(app, "Chưa có video nào được đánh dấu để xuất.");
        return;
    }
    let app2 = app.clone();
    app.dialog()
        .file()
        .set_title("Xuất danh sách video đã đánh dấu")
        .set_file_name("vn-reel-bookmarks.json")
        .add_filter("JSON của VN Reel", &["json"])
        .add_filter("HTML bookmark (trình duyệt)", &["html", "htm"])
        .save_file(move |path| {
            let Some(path) = path.and_then(|f| f.into_path().ok()) else { return };
            let is_html = path
                .extension()
                .map(|e| e.eq_ignore_ascii_case("html") || e.eq_ignore_ascii_case("htm"))
                .unwrap_or(false);
            let content = if is_html {
                let mut out = String::from(
                    "<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<META HTTP-EQUIV=\"Content-Type\" CONTENT=\"text/html; charset=UTF-8\">\n<TITLE>VN Reel — Video đã đánh dấu</TITLE>\n<H1>VN Reel — Video đã đánh dấu</H1>\n<DL><p>\n",
                );
                for b in &list {
                    let name = if b.title.is_empty() { b.url.clone() } else { b.title.clone() };
                    out.push_str(&format!(
                        "    <DT><A HREF=\"{}\" ADD_DATE=\"{}\">{}</A>\n",
                        html_escape(&b.url),
                        b.saved_at,
                        html_escape(&name)
                    ));
                }
                out.push_str("</DL><p>\n");
                out
            } else {
                serde_json::to_string_pretty(&list).unwrap_or_else(|_| "[]".to_string())
            };
            match std::fs::write(&path, content) {
                Ok(()) => toast(
                    &app2,
                    &format!("Đã xuất {} video đã đánh dấu.", list.len()),
                ),
                Err(e) => toast(&app2, &format!("Xuất danh sách lỗi: {e}")),
            }
        });
}

/// Đọc danh sách từ file JSON (mảng của VN Reel hoặc {bookmarks:[...]})
/// hoặc HTML bookmark (lấy mọi link reel + chữ trong thẻ A).
fn parse_bookmarks_file(text: &str) -> Vec<Bookmark> {
    let mut out: Vec<Bookmark> = Vec::new();
    if let Ok(value) = serde_json::from_str::<serde_json::Value>(text) {
        let items = if let Some(arr) = value.as_array() {
            arr.clone()
        } else if let Some(arr) = value.get("bookmarks").and_then(|v| v.as_array()) {
            arr.clone()
        } else {
            Vec::new()
        };
        for item in items {
            let raw_url = item.get("url").and_then(|v| v.as_str()).unwrap_or("");
            let Some(url) = normalize_reel_url(raw_url) else { continue };
            let title = item
                .get("title")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .chars()
                .take(160)
                .collect();
            let saved_at = item
                .get("saved_at")
                .or_else(|| item.get("add_date"))
                .and_then(|v| v.as_u64())
                .unwrap_or_else(now_secs);
            out.push(Bookmark { url, title, saved_at });
        }
        if !out.is_empty() {
            return out;
        }
    }
    // HTML: quét HREF="..." rồi lấy chữ tới </A> làm tiêu đề.
    let lower = text.to_lowercase();
    let mut pos = 0;
    while let Some(found) = lower[pos..].find("href=\"") {
        let start = pos + found + 6;
        let Some(end_rel) = text[start..].find('"') else { break };
        let raw_url = &text[start..start + end_rel];
        let after = start + end_rel + 1;
        if let Some(url) = normalize_reel_url(raw_url) {
            let mut title = String::new();
            if let Some(gt_rel) = text[after..].find('>') {
                let tstart = after + gt_rel + 1;
                if let Some(close_rel) = lower[tstart..].find("</a>") {
                    title = text[tstart..tstart + close_rel]
                        .replace("&amp;", "&")
                        .replace("&lt;", "<")
                        .replace("&gt;", ">")
                        .replace("&quot;", "\"")
                        .split_whitespace()
                        .collect::<Vec<_>>()
                        .join(" ")
                        .chars()
                        .take(160)
                        .collect();
                }
            }
            out.push(Bookmark { url, title, saved_at: now_secs() });
        }
        pos = after;
    }
    out
}

fn import_bookmarks(app: &tauri::AppHandle) {
    let app2 = app.clone();
    app.dialog()
        .file()
        .set_title("Nhập danh sách video đã đánh dấu")
        .add_filter("Danh sách đánh dấu (JSON/HTML)", &["json", "html", "htm"])
        .pick_file(move |path| {
            let Some(path) = path.and_then(|f| f.into_path().ok()) else { return };
            let text = match std::fs::read_to_string(&path) {
                Ok(t) => t,
                Err(e) => {
                    toast(&app2, &format!("Đọc file nhập lỗi: {e}"));
                    return;
                }
            };
            let incoming = parse_bookmarks_file(&text);
            if incoming.is_empty() {
                toast(&app2, "File không có link reel hợp lệ nào để nhập.");
                return;
            }
            let mut added = 0usize;
            update_bookmarks(|list| {
                for item in incoming {
                    if !list.iter().any(|b| b.url == item.url) {
                        list.push(item);
                        added += 1;
                    }
                }
            });
            toast(
                &app2,
                &format!("Đã nhập thêm {added} video đã đánh dấu (trùng link thì bỏ qua)."),
            );
        });
}

fn settings_js(s: &Settings) -> String {
    serde_json::json!({
        "hideDescription": s.hide_description,
        "autoNext": s.auto_next,
        "playbackRate": s.playback_rate,
        "hideActions": s.hide_actions,
        "volume": s.volume,
        "showDonate": s.show_donate,
        // null = chưa chọn, inject tự hiểu mặc định BẬT ẩn trên mobile.
        "mobileHideCaption": s.mobile_hide_caption,
        "mobileHideActions": s.mobile_hide_actions,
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
    #[cfg(desktop)]
    let _ = window.set_always_on_top(settings().always_on_top);
    #[cfg(mobile)]
    let _ = window;
}

/// Toàn màn hình thật: ẩn HẾT thanh tiêu đề + thanh menu, chỉ còn
/// video (bố dặn 17/12). Thoát thì hiện lại cả hai.
fn set_fullscreen_mode(window: &WebviewWindow, full: bool) {
    if full {
        #[cfg(desktop)]
        {
            let _ = window.hide_menu();
            let _ = window.set_decorations(false);
        }
        #[cfg(desktop)]
        let _ = window.set_fullscreen(true);
        if let Some(app) = window.app_handle().get_webview_window("main") {
            let _ = app.eval(
                "window.__vnReelToast && window.__vnReelToast('Toàn màn hình — F11 hoặc Esc để thoát')",
            );
        }
    } else {
        #[cfg(desktop)]
        let _ = window.set_fullscreen(false);
        #[cfg(desktop)]
        {
            let _ = window.set_decorations(true);
            let _ = window.show_menu();
        }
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
/// (Mobile: hệ thống tự xoay theo cảm biến, hàm này không làm gì.)
#[cfg(mobile)]
fn toggle_orientation(_window: &WebviewWindow) {}

#[cfg(desktop)]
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
        || path.starts_with("/two-factor")
        || path.starts_with("/twofactor")
        || path.starts_with("/security")
        || path.starts_with("/identity")
        || path.starts_with("/confirmemail")
        || path.starts_with("/confirm")
        || path.starts_with("/auth")
        || path.starts_with("/oauth")
        || path.starts_with("/dialog/oauth")
        || path.starts_with("/unified/")
        || path.starts_with("/captcha")
        || path.starts_with("/challenge")
}

/// Đường trang chủ/feed/profile đã biết: không hưởng ân hạn auth,
/// thấy là kéo về Reels (đăng nhập xong Facebook đáp về '/' và lịch
/// sử back còn trang chủ — login6 vuốt back nhảy trang chủ ở luôn
/// vì '/' từng nằm trong whitelist).
fn facebook_known_non_reel_path(path: &str) -> bool {
    path == "/"
        || path == "/home.php"
        || path == "/profile.php"
        || path.starts_with("/watch")
        || path.starts_with("/groups")
        || path.starts_with("/friends")
        || path.starts_with("/marketplace")
        || path.starts_with("/notifications")
        || path.starts_with("/messages")
        || path.starts_with("/bookmarks")
        || path.starts_with("/pages")
        || path.starts_with("/events")
        || path.starts_with("/gaming")
        || path == "/me"
        || path.starts_with("/me/")
}

/// Đã thấy trang auth trong lượt đăng nhập này chưa: đáp Reels sau
/// đó thì xóa ân hạn để guard siết chặt ngay.
static LOGIN_AUTH_SEEN: std::sync::atomic::AtomicBool =
    std::sync::atomic::AtomicBool::new(false);
fn note_facebook_path(path: &str) {
    if facebook_path_allowed(path) && !path.starts_with("/reel") {
        LOGIN_AUTH_SEEN.store(true, std::sync::atomic::Ordering::SeqCst);
    } else if path.starts_with("/reel")
        && LOGIN_AUTH_SEEN.swap(false, std::sync::atomic::Ordering::SeqCst)
    {
        LOGIN_GRACE_UNTIL.store(0, std::sync::atomic::Ordering::SeqCst);
    }
}

/// Mở URL ngoài bằng trình duyệt hệ thống (Android intent qua opener
/// plugin) trên THREAD RIÊNG: gọi open_url đồng bộ ngay trong callback
/// điều hướng của WebView Android dễ treo/crash khi chuyển activity
/// (bố báo ấn 🎁 donate treo rồi crash out 17/12). Lỗi thì báo toast
/// nhẹ trong app, tuyệt đối không điều hướng WebView Reels đi.
fn open_external_url(app: tauri::AppHandle, url: String) {
    std::thread::spawn(move || {
        if let Err(e) = app.opener().open_url(&url, None::<&str>) {
            eprintln!("[VN Reel] không mở được trình duyệt ngoài: {e}");
            toast(&app, "Không mở được trình duyệt ngoài, bố thử lại sau nhé.");
        }
    });
}

/// Bật cookie bên thứ ba cho WebView Android: mặc định Android
/// (target >= Lollipop) CHẶN cookie bên thứ ba, iframe captcha của
/// Meta (khác origin với trang login) không đặt/đọc được cookie nên
/// khung xác thực trắng/trống (login5 17/12). Wry không tự bật
/// (RustWebView.kt chỉ bật JS/DOM storage), nên gọi CookieManager
/// qua JNI handle của Tauri trên thread WebView. Kèm
/// setSupportMultipleWindows cho luồng xác thực mở cửa sổ con.
#[cfg(target_os = "android")]
fn enable_android_third_party_cookies(window: &WebviewWindow) {
    let _ = window.with_webview(|platform| {
        platform.jni_handle().exec(|env, _activity, webview| {
            if webview.is_null() {
                return;
            }
            if let Ok(cm_class) = env.find_class("android/webkit/CookieManager") {
                if let Ok(cm) = env
                    .call_static_method(
                        cm_class,
                        "getInstance",
                        "()Landroid/webkit/CookieManager;",
                        &[],
                    )
                    .and_then(|v| v.l())
                {
                    let _ = env.call_method(
                        &cm,
                        "setAcceptCookie",
                        "(Z)V",
                        &[jni::objects::JValue::Bool(1)],
                    );
                    let _ = env.call_method(
                        &cm,
                        "setAcceptThirdPartyCookies",
                        "(Landroid/webkit/WebView;Z)V",
                        &[
                            jni::objects::JValue::Object(webview),
                            jni::objects::JValue::Bool(1),
                        ],
                    );
                }
            }
            if let Ok(settings) = env
                .call_method(
                    webview,
                    "getSettings",
                    "()Landroid/webkit/WebSettings;",
                    &[],
                )
                .and_then(|v| v.l())
            {
                let _ = env.call_method(
                    &settings,
                    "setSupportMultipleWindows",
                    "(Z)V",
                    &[jni::objects::JValue::Bool(1)],
                );
                let _ = env.call_method(
                    &settings,
                    "setJavaScriptCanOpenWindowsAutomatically",
                    "(Z)V",
                    &[jni::objects::JValue::Bool(1)],
                );
            }
        });
    });
}

/// Điều hướng WebView sang trang login TRÊN MAIN THREAD.
/// login2 gọi window.navigate() từ thread phụ trong callback
/// on_navigation và chết lặng trên Android (toast hiện, pathname
/// đứng /reel/ trên máy bố 17/12) — Android WebView chỉ nhận lệnh
/// điều hướng ở UI thread.
fn navigate_to_login(app: &tauri::AppHandle) -> Result<(), String> {
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs()).unwrap_or(0);
    LOGIN_GRACE_UNTIL.store(now + 60, std::sync::atomic::Ordering::SeqCst);
    nav_log_push(app, "open_login".to_string());
    let app2 = app.clone();
    app.run_on_main_thread(move || {
        // Kết quả navigate đẩy ngược xuống stamp: invoke ok trước đây
        // chỉ nghĩa là đã xếp hàng main thread, lỗi navigate chỉ vào
        // eprintln không ai thấy (login4).
        let report = |window: &WebviewWindow, msg: String| {
            eprintln!("[VN Reel] {msg}");
            let _ = window.eval(&format!(
                "window.__vnReelLoginNav = {msg:?};"
            ));
        };
        match app2.get_webview_window("main") {
            Some(window) => match LOGIN_URL.parse() {
                Ok(url) => match window.navigate(url) {
                    Ok(()) => report(&window, "navigate www-login ok".to_string()),
                    Err(e) => report(&window, format!("navigate www-login lỗi: {e}")),
                },
                Err(e) => report(&window, format!("URL login không hợp lệ: {e}")),
            },
            None => eprintln!("[VN Reel] navigate login: không có cửa sổ main"),
        }
    })
    .map_err(|e| e.to_string())
}

/// Tauri command cho nút Đăng nhập mobile gọi qua
/// window.__TAURI__.core.invoke('open_login') — cầu IPC chính thức,
/// thay cầu vn-reel.invalid chết lặng. Chỉ điều hướng tới URL login
/// cố định phía Rust, trang web không truyền được địa chỉ tùy ý.
#[tauri::command]
fn open_login(app: tauri::AppHandle) -> Result<(), String> {
    navigate_to_login(&app)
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
            "/bookmark-add" => {
                let (mut burl, mut btitle) = (String::new(), String::new());
                for (k, v) in url.query_pairs() {
                    match k.as_ref() {
                        "url" => burl = v.into_owned(),
                        "title" => btitle = v.into_owned(),
                        _ => {}
                    }
                }
                add_bookmark(app, &burl, &btitle);
            }
            "/bookmark-list" => push_bookmarks_to_page(app),
            "/bookmark-remove" => {
                for (k, v) in url.query_pairs() {
                    if k.as_ref() == "url" {
                        remove_bookmark(app, &v);
                    }
                }
            }
            "/bookmark-clear" => clear_bookmarks(app),
            "/toggle-mobile-caption" => {
                // Nút gộp mobile: đảo lựa chọn ẩn caption (chưa chọn =
                // đang bật mặc định nên lần bấm đầu là tắt), lưu bền
                // rồi áp lại xuống trang.
                update_settings(|s| {
                    s.mobile_hide_caption = Some(!s.mobile_hide_caption.unwrap_or(true));
                });
                if let Some(window) = app.get_webview_window("main") {
                    apply_settings_to_page(&window);
                }
            }
            "/toggle-mobile-actions" => {
                update_settings(|s| {
                    s.mobile_hide_actions = Some(!s.mobile_hide_actions.unwrap_or(true));
                });
                if let Some(window) = app.get_webview_window("main") {
                    apply_settings_to_page(&window);
                }
            }
            "/login" => {
                // Cầu cũ giữ làm dự phòng, nhưng điều hướng trên
                // main thread (thread phụ chết lặng trên Android).
                let _ = navigate_to_login(app);
            }
            "/retry" => {
                // Nút Thử lại trên trang lỗi thân thiện của app.
                if let Some(window) = app.get_webview_window("main") {
                    if let Ok(url) = REELS_URL.parse() {
                        let _ = window.navigate(url);
                    }
                }
            }
            "/clear-cache" => {
                // Xóa cache WebView2 (Cache/Code Cache/GPUCache) giữ
                // nguyên cookie đăng nhập, rồi tải lại Reels.
                let app2 = app.clone();
                std::thread::spawn(move || {
                    if let Ok(base) = app2.path().app_local_data_dir() {
                        for sub in [
                            "EBWebView/Default/Cache",
                            "EBWebView/Default/Code Cache",
                            "EBWebView/Default/GPUCache",
                            "EBWebView/GrShaderCache",
                            "EBWebView/ShaderCache",
                        ] {
                            let _ = std::fs::remove_dir_all(base.join(sub));
                        }
                    }
                    toast(&app2, "Đã xóa cache, đang tải lại Reels…");
                    if let Some(window) = app2.get_webview_window("main") {
                        if let Ok(url) = REELS_URL.parse() {
                            let _ = window.navigate(url);
                        }
                    }
                });
            }
            "/donate" => {
                // Nút mời cafe 🎁: mở donate.so1.asia bằng trình duyệt
                // mặc định. URL cố định phía Rust, trang web không
                // truyền được địa chỉ tùy ý qua cầu nối này.
                open_external_url(app.clone(), DONATE_URL.to_string());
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
        open_external_url(app.clone(), url.to_string());
        return false;
    }
    nav_log_push(app, format!("{host}{}", url.path()));
    note_facebook_path(url.path());
    if facebook_path_allowed(url.path())
        || (login_grace_active() && !facebook_known_non_reel_path(url.path()))
    {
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

    #[cfg(not(windows))]
    {
        // Android/không-Windows: không có curl.exe — tải bằng ureq (TLS).
        let ok = (|| -> bool {
            let resp = match ureq::get(media_url).call() {
                Ok(r) => r,
                Err(_) => return false,
            };
            // Stream thẳng xuống file .part (io::copy đệm nhỏ), không
            // nạp cả video vào RAM — tránh crash bộ nhớ trên Android.
            let mut reader = resp.into_reader();
            let mut file = match std::fs::File::create(&part) {
                Ok(f) => f,
                Err(_) => return false,
            };
            std::io::copy(&mut reader, &mut file).is_ok()
        })();
        if !ok {
            let _ = std::fs::remove_file(&part);
            return Err("không tải được file media, kiểm tra mạng rồi thử lại".to_string());
        }
    }
    #[cfg(windows)]
    let curl_ok = hidden_command("curl.exe")
        .args(["-L", "--fail", "--silent", "--show-error", "-o"])
        .arg(&part)
        .arg(media_url)
        .status()
        .map(|s| s.success())
        .unwrap_or(false);
    #[cfg(windows)]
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
#[cfg(mobile)]
fn sync_speed_checks(_app: &tauri::AppHandle, _rate: f64) {}

#[cfg(desktop)]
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
    #[cfg(not(windows))]
    {
        // Mobile: clipboard API trong trang là đường chính; cầu nối này
        // chỉ là dự phòng của Windows (clip.exe).
        let _ = text;
        toast(app, "Chưa copy được link, thử lại sau.");
        return;
    }
    #[cfg(windows)]
    use std::io::Write;
    #[cfg(windows)]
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
    #[cfg(windows)]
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

#[cfg(desktop)]
struct MenuChecks {
    on_top: CheckMenuItem<tauri::Wry>,
    hide_desc: CheckMenuItem<tauri::Wry>,
    auto_next: CheckMenuItem<tauri::Wry>,
    hide_actions: CheckMenuItem<tauri::Wry>,
    show_donate: CheckMenuItem<tauri::Wry>,
    speed: Vec<(f64, CheckMenuItem<tauri::Wry>)>,
}

#[cfg(desktop)]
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
    let bookmark_add = MenuItemBuilder::with_id("bookmark-add", "Đánh dấu video này")
        .accelerator("CmdOrCtrl+B")
        .build(app)?;
    let bookmark_list =
        MenuItemBuilder::with_id("bookmark-list", "Video đã đánh dấu…").build(app)?;
    let bookmark_export =
        MenuItemBuilder::with_id("bookmark-export", "Xuất danh sách đánh dấu…").build(app)?;
    let bookmark_import =
        MenuItemBuilder::with_id("bookmark-import", "Nhập danh sách đánh dấu…").build(app)?;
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
            &bookmark_add,
            &bookmark_list,
            &bookmark_export,
            &bookmark_import,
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![open_login]);
    // single-instance + window-state là plugin desktop, không có bản mobile.
    #[cfg(desktop)]
    {
        builder = builder
            .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.show();
                    let _ = window.set_focus();
                    apply_always_on_top(&window);
                }
            }))
            .plugin(tauri_plugin_window_state::Builder::default().build());
    }
    builder = builder
        .setup(|app| {
            load_settings(app.handle());
            load_bookmarks(app.handle());
            let handle = app.handle().clone();
            let nav_handle = handle.clone();
            let init_script = format!(
                "window.__vnReelPlatform = '{}';\nwindow.__vnReelSettings = {};\n{}",
                PLATFORM,
                settings_js(&settings()),
                INJECT_JS
            );
            let mut window_builder = WebviewWindowBuilder::new(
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
            .initialization_script(&init_script)
            // KHÔNG gọi .incognito(false): mặc định WebView đã lưu
            // cookie bền như trình duyệt thường (bản 0.1.0 chạy tốt
            // không có dòng này). Gọi tường minh ở 0ca0f415 là thay
            // đổi builder desktop duy nhất chạm tầng WebView2
            // (controller options/InPrivate) và trùng mốc bố báo bản
            // PC mới "refused to connect" trong khi bản cũ/Edge/
            // Chrome vào bình thường — gỡ để trở lại đúng cấu hình
            // 0.1.0, đăng nhập vẫn giữ như trước.
            .on_navigation(move |url| on_navigation(&nav_handle, url))
            .on_page_load(|window, payload| {
                if payload.event() != tauri::webview::PageLoadEvent::Finished {
                    return;
                }
                let url = payload.url();
                let host = url.host_str().unwrap_or("");
                if host == "facebook.com" || host.ends_with(".facebook.com") {
                    AUTO_RETRIED.store(false, std::sync::atomic::Ordering::SeqCst);
                    nav_log_push(window.app_handle(), format!("loaded {host}{}", url.path()));
                    note_facebook_path(url.path());
                    if facebook_known_non_reel_path(url.path()) {
                        if let Ok(reels) = REELS_URL.parse() {
                            let _ = window.navigate(reels);
                        }
                    }
                    return;
                }
                // Trang lỗi kết nối của WebView (chrome-error://…):
                // tự thử lại 1 lần sau 3 giây, vẫn lỗi thì hiện trang
                // lỗi thân thiện của app thay màn hình "refused to
                // connect" khó hiểu.
                if url.scheme() == "chrome-error" || url.scheme() == "edge-error" {
                    if !AUTO_RETRIED.swap(true, std::sync::atomic::Ordering::SeqCst) {
                        let window2 = window.clone();
                        std::thread::spawn(move || {
                            std::thread::sleep(std::time::Duration::from_secs(3));
                            if let Ok(url) = REELS_URL.parse() {
                                let _ = window2.navigate(url);
                            }
                        });
                    } else if let Ok(url) = ERROR_PAGE.parse() {
                        let _ = window.navigate(url);
                    }
                }
            });
            // Android: UA Chrome mobile (không chứa dấu "wv" của WebView)
            // để Facebook phục vụ giao diện mobile và đỡ chặn đăng nhập.
            #[cfg(mobile)]
            {
                window_builder = window_builder.user_agent(
                    "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36",
                );
            }
            #[cfg(desktop)]
            {
                window_builder = window_builder
                    .always_on_top(settings().always_on_top)
                    // UA Chrome desktop hiện hành, không chứa dấu vết
                    // WebView2/Edge (Edg/…) — mặc định WebView2 lộ
                    // "Edg" và có thể bị Facebook đối xử khác Chrome
                    // thật (bố báo app "refused to connect" trong khi
                    // Edge/Chrome vào bình thường, 17/12).
                    .user_agent(
                        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36",
                    );
            }
            let window = window_builder.build()?;
            #[cfg(target_os = "android")]
            enable_android_third_party_cookies(&window);

            #[cfg(desktop)]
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

            #[cfg(desktop)]
            {
                let menu = build_menu(&handle)?;
                app.set_menu(menu)?;
                if window.is_fullscreen().unwrap_or(false) {
                    let _ = window.hide_menu();
                    let _ = window.set_decorations(false);
                }
            }
            #[cfg(mobile)]
            let _ = &handle;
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
        });
    #[cfg(desktop)]
    {
        builder = builder.on_menu_event(|app, event| match event.id().as_ref() {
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
            "bookmark-add" => {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.eval(
                        "window.__vnReelBookmarkCurrent && window.__vnReelBookmarkCurrent()",
                    );
                }
            }
            "bookmark-list" => push_bookmarks_to_page(app),
            "bookmark-export" => export_bookmarks(app),
            "bookmark-import" => import_bookmarks(app),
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
                        "{APP_NAME} {}\nApp chỉ để xem video Facebook Reels.\nCơ chế tải video: Facebook Media Downloader của TungLV.\nThư mục lưu video: {}\n\nPhím tắt: ↑/↓ chuyển video · Ctrl+↑/Ctrl+↓ âm lượng · < > tốc độ phát · M tắt tiếng · F/F11 toàn màn hình · Ctrl+O xoay ngang/dọc · Ctrl+T luôn nổi · Ctrl+D ẩn mô tả · Ctrl+Shift+H ẩn nút tương tác · Ctrl+Shift+N tự lướt · Ctrl+S tải video · Ctrl+Shift+S chụp khung hình · Ctrl+Shift+C copy link reel · Ctrl+B đánh dấu video để xem lại (menu Xem → Video đã đánh dấu…, xuất/nhập danh sách JSON/HTML).\nNút 🎁 góc dưới trái: mời tác giả ly cafe ({DONATE_URL}), bật/tắt ở menu Xem.\n\n{DISCLAIMER}\n\nCopyright TungTQ\n{WEBSITE}",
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
        });
    }
    builder
        .run(tauri::generate_context!())
        .expect("không khởi động được VN Reel");
}
