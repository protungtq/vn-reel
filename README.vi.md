# VN Reel

App desktop **chỉ để xem video Facebook Reels** — mở thẳng
[facebook.com/reel](https://www.facebook.com/reel/) trong cửa sổ **ngang
kiểu PC** (mặc định 1280×720), giấu thanh điều hướng/cột bên của Facebook và
chặn điều hướng lạc sang phần khác. Không liên kết với Meta.

- Tauri 2 (Rust + webview hệ thống), không framework JS.
- Giữ phiên đăng nhập Facebook trong app; nhớ kích thước/vị trí, khổ
  ngang/dọc và mọi lựa chọn bật/tắt tính năng.
- **Xoay ngang/dọc**: nút nổi ⟳ góc dưới phải, menu Xem → Xoay ngang/dọc,
  hoặc Ctrl+O — đổi qua lại ngang 1280×720 ↔ dọc 420×840, giữ tâm cửa sổ.
  Khổ dọc kéo hẹp được xuống 320px như màn hình điện thoại.
- **Toàn màn hình**: nút nổi ⛶, menu Xem → Toàn màn hình, F hoặc F11;
  thoát bằng Esc/F11. Video dọc cao hết màn hình, căn giữa nền đen,
  không dàn ngang, không méo hình.
- **Quay lại / Về Reels**: nút nổi ← và ⌂ góc dưới phải, menu Xem →
  Quay lại / Về Reels, hoặc Alt+← / Alt+Home. Bấm tên/avatar người đăng
  không còn nhảy sang trang cá nhân.
- **Luôn nổi trên cùng** (menu Xem, Ctrl+T): ghim app trên màn hình,
  chuyển sang cửa sổ khác app vẫn nổi.
- **Bình luận**: bấm icon bình luận của video để mở khung bình luận xem
  như thường, đóng bằng nút X của Facebook.
- **Ẩn mô tả video** (menu Xem, Ctrl+D): giấu tên người đăng/caption/
  hashtag cho màn hình sạch.
- **Tự lướt video tiếp theo** (menu Xem, Ctrl+Shift+N): phát hết video
  đang xem thì tự cuộn sang video kế.
- **Tải video đang xem**: nút nổi ⬇ góc dưới phải, menu Xem → Tải video
  đang xem, hoặc Ctrl+S. Video tải về thư mục **Download** bằng
  [yt-dlp](https://github.com/yt-dlp/yt-dlp) (lần đầu app tự tải
  `yt-dlp.exe` vào thư mục dữ liệu của app, các lần sau dùng lại; không
  lưu cookie/mật khẩu). Chỉ tải được video công khai; video yêu cầu
  đăng nhập/quyền riêng có thể tải lỗi.
- Phím tắt khác: ↑/↓ hoặc J/K chuyển video · Space tạm dừng/phát · M tắt
  tiếng · R tải lại.
- Link ngoài Facebook mở bằng trình duyệt hệ thống.
- Chưa có updater (chưa có khóa ký) — cập nhật bằng cách tải bản mới từ
  GitHub Releases.

## Điều khoản miễn trừ trách nhiệm

VN Reel chỉ là công cụ xem/tải video theo yêu cầu của người dùng, không
liên kết với Meta. **Người dùng tự tải và tự chịu trách nhiệm về bản
quyền nội dung cũng như việc tuân thủ điều khoản của Facebook.** Chỉ tải
video bạn có quyền tải.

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
