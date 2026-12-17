// VN Reel — app desktop chỉ để xem video Facebook Reels.
// Tauri 2 (Rust + webview hệ thống), không framework JS.
// Copyright TungTQ — https://so1.asia — giấy phép MIT.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{
    menu::{CheckMenuItemBuilder, MenuBuilder, MenuItemBuilder, SubmenuBuilder},
    LogicalSize, Manager, PhysicalPosition, Url, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder,
};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

const APP_NAME: &str = "VN Reel";
const REELS_URL: &str = "https://www.facebook.com/reel/";
const WEBSITE: &str = "https://so1.asia";
const INJECT_JS: &str = include_str!("inject.js");

static ALWAYS_ON_TOP: AtomicBool = AtomicBool::new(false);

// Khổ cửa sổ: mặc định NGANG kiểu PC; dọc là tùy chọn qua nút Xoay.
// Lựa chọn được nhớ gián tiếp qua plugin window-state (kích thước/vị trí).
const LANDSCAPE: (f64, f64) = (1280.0, 720.0);
const LANDSCAPE_MIN: (f64, f64) = (800.0, 500.0);
const PORTRAIT: (f64, f64) = (480.0, 860.0);
const PORTRAIT_MIN: (f64, f64) = (360.0, 560.0);

/// Bật/tắt toàn màn hình thật của cửa sổ Tauri (không phải fullscreen HTML5).
fn toggle_fullscreen(window: &WebviewWindow) {
    let is_full = window.is_fullscreen().unwrap_or(false);
    let _ = window.set_fullscreen(!is_full);
}

/// Xoay ngang ↔ dọc: đổi khổ cửa sổ, giữ nguyên tâm cửa sổ.
fn toggle_orientation(window: &WebviewWindow) {
    // Đang toàn màn hình thì thoát trước rồi mới đổi khổ.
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
    // Nới/siết giới hạn tối thiểu theo khổ đích trước khi đổi kích thước,
    // kẻo min ngang 800 chặn khổ dọc 480.
    let _ = window.set_min_size(Some(LogicalSize::new(min.0, min.1)));

    // Giữ tâm: vị trí mới = tâm cũ − nửa kích thước ngoài mới.
    // Kích thước ngoài mới ≈ khổ đích (logical × scale) + phần khung cửa sổ.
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
    // Nút nổi + phím F/Esc trong trang gọi về Rust qua điều hướng tới host
    // nội bộ này: bị chặn tại đây, không cấp IPC cho nội dung web từ xa.
    if host == "vn-reel.invalid" {
        if let Some(window) = app.get_webview_window("main") {
            match url.path() {
                "/rotate" => toggle_orientation(&window),
                "/fullscreen" => toggle_fullscreen(&window),
                "/exit-fullscreen" => {
                    if window.is_fullscreen().unwrap_or(false) {
                        let _ = window.set_fullscreen(false);
                    }
                }
                _ => {}
            }
        }
        return false;
    }
    let is_facebook = host == "facebook.com" || host.ends_with(".facebook.com");
    if !is_facebook {
        // Link ngoài Facebook: mở trình duyệt hệ thống, app ở nguyên Reels.
        let _ = app.opener().open_url(url.as_str(), None::<&str>);
        return false;
    }
    if facebook_path_allowed(url.path()) {
        return true;
    }
    // Trong Facebook nhưng ngoài danh sách cho phép (trang cá nhân, /watch,
    // /groups, feed...): hủy điều hướng, kéo về Reels. Kiểm tra pathname
    // hiện tại trong JS để không reload vòng lặp khi đang ở /reel/.
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.eval(&format!(
            "if (!location.pathname.startsWith('/reel')) location.replace({REELS_URL:?})"
        ));
    }
    false
}

fn build_menu(app: &tauri::AppHandle) -> tauri::Result<tauri::menu::Menu<tauri::Wry>> {
    let back = MenuItemBuilder::with_id("back", "Quay lại")
        .accelerator("Alt+Left")
        .build(app)?;
    let home = MenuItemBuilder::with_id("home", "Về Reels")
        .accelerator("Alt+Home")
        .build(app)?;
    let reload = MenuItemBuilder::with_id("reload", "Tải lại")
        .accelerator("CmdOrCtrl+R")
        .build(app)?;
    let on_top = CheckMenuItemBuilder::with_id("always-on-top", "Luôn nổi trên cùng")
        .accelerator("CmdOrCtrl+T")
        .build(app)?;
    let rotate = MenuItemBuilder::with_id("rotate", "Xoay ngang/dọc")
        .accelerator("CmdOrCtrl+O")
        .build(app)?;
    let fullscreen = MenuItemBuilder::with_id("fullscreen", "Toàn màn hình")
        .accelerator("F11")
        .build(app)?;
    let about = MenuItemBuilder::with_id("about", format!("Về {APP_NAME}")).build(app)?;
    let quit = MenuItemBuilder::with_id("quit", "Thoát")
        .accelerator("CmdOrCtrl+Q")
        .build(app)?;

    let view = SubmenuBuilder::new(app, "Xem")
        .items(&[&back, &home, &reload, &rotate, &fullscreen, &on_top])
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
            }
        }))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let handle = app.handle().clone();
            let nav_handle = handle.clone();
            let window = WebviewWindowBuilder::new(
                app,
                "main",
                WebviewUrl::External(REELS_URL.parse().expect("URL Reels hợp lệ")),
            )
            .title(APP_NAME)
            // Mặc định ngang kiểu PC. Min để lỏng lúc dựng để window-state
            // khôi phục được khổ dọc đã nhớ; siết lại ngay sau khi dựng.
            .inner_size(LANDSCAPE.0, LANDSCAPE.1)
            .min_inner_size(PORTRAIT_MIN.0, PORTRAIT_MIN.1)
            .resizable(true)
            .initialization_script(INJECT_JS)
            .on_navigation(move |url| on_navigation(&nav_handle, url))
            .build()?;

            // Siết min theo khổ hiện tại (ngang 800×500, dọc 360×560).
            if let Ok(inner) = window.inner_size() {
                let min = if inner.width >= inner.height {
                    LANDSCAPE_MIN
                } else {
                    PORTRAIT_MIN
                };
                let _ = window.set_min_size(Some(LogicalSize::new(min.0, min.1)));
            }

            let menu = build_menu(&handle)?;
            app.set_menu(menu)?;
            Ok(())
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
            "always-on-top" => {
                let next = !ALWAYS_ON_TOP.load(Ordering::Relaxed);
                ALWAYS_ON_TOP.store(next, Ordering::Relaxed);
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.set_always_on_top(next);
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
                        "{APP_NAME} {}\nApp chỉ để xem video Facebook Reels.\n\nCopyright TungTQ\n{WEBSITE}",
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
