# VN Reel

App desktop **chỉ để xem video Facebook Reels** — mở thẳng
[facebook.com/reel](https://www.facebook.com/reel/) trong cửa sổ **ngang
kiểu PC** (mặc định 1280×720), giấu thanh điều hướng/cột bên của Facebook và
chặn điều hướng lạc sang phần khác. Không liên kết với Meta.

- Tauri 2 (Rust + webview hệ thống), không framework JS.
- Giữ phiên đăng nhập Facebook trong app; nhớ kích thước/vị trí và khổ
  ngang/dọc đã chọn.
- **Xoay ngang/dọc**: nút nổi ⟳ góc dưới phải, menu Xem → Xoay ngang/dọc,
  hoặc Ctrl+O — đổi qua lại ngang 1280×720 ↔ dọc 480×860, giữ tâm cửa sổ.
- **Toàn màn hình**: nút nổi ⛶, menu Xem → Toàn màn hình, F hoặc F11;
  thoát bằng Esc/F11. Video dọc căn giữa nền đen, không méo hình.
- **Quay lại / Về Reels**: nút nổi ← và ⌂ góc dưới phải, menu Xem →
  Quay lại / Về Reels, hoặc Alt+← / Alt+Home. Bấm tên/avatar người đăng
  không còn nhảy sang trang cá nhân.
- Phím tắt khác: ↑/↓ hoặc J/K chuyển video · Space tạm dừng/phát · M tắt
  tiếng · R tải lại · Ctrl+T luôn nổi trên cùng.
- Link ngoài Facebook mở bằng trình duyệt hệ thống.
- Bản đầu **chưa có updater** (chưa có khóa ký) — cập nhật bằng cách tải bản
  mới từ GitHub Releases.

## Build (Windows)

```powershell
npm install
python branding/restore-binaries.py
npx tauri build --bundles nsis
```

Hoặc đẩy lên `main` để GitHub Actions tự build (setup NSIS + bản portable),
tag lấy từ `version` trong `src-tauri/tauri.conf.json`.

## Khi Facebook đổi giao diện

Phần giấu giao diện thừa nằm ở `src-tauri/src/inject.js` (CSS + selector).
Nếu thanh điều hướng/cột bên hiện lại, sửa selector trong file đó rồi build lại;
script viết phòng thủ nên selector trượt không làm vỡ trang.

Copyright TungTQ — https://so1.asia — giấy phép MIT.
