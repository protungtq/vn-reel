fn main() {
    // Tauri 2: app command gọi từ origin REMOTE (facebook.com) bị ACL
    // từ chối nếu không khai ở đây + cấp allow-<command> trong
    // capability có remote.urls (login3: invoke lỗi, pathname đứng
    // /reel/). Khai open_login để sinh permission allow-open-login.
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(&["open_login"])),
    )
    .expect("failed to run tauri-build");
}
