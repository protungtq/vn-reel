# VN Reel

App desktop **chỉ để xem video Facebook Reels** — mở thẳng
[facebook.com/reel](https://www.facebook.com/reel/) trong cửa sổ **ngang
kiểu PC** (mặc định 1280×720), giấu thanh điều hướng/cột bên của Facebook và
chặn điều hướng lạc sang phần khác. Không liên kết với Meta.

- Tauri 2 (Rust + webview hệ thống), không framework JS.
- Giữ phiên đăng nhập Facebook trong app; nhớ kích thước/vị trí, khổ
  ngang/dọc và mọi lựa chọn bật/tắt tính năng.
- **Xoay ngang/dọc**: nút ⟳ trong menu nút nổi góc dưới phải, menu Xem → Xoay ngang/dọc,
  hoặc Ctrl+O — đổi qua lại ngang 1280×720 ↔ dọc 420×840, giữ tâm cửa sổ.
  Khổ dọc kéo hẹp được xuống 320px như màn hình điện thoại.
- **Toàn màn hình**: nút ⛶ trong menu nút nổi, menu Xem → Toàn màn hình, F hoặc F11;
  ẩn hết thanh tiêu đề + thanh menu, chỉ còn video; thoát bằng Esc/F11. Video dọc cao hết màn hình, căn giữa nền đen,
  không dàn ngang, không méo hình.
- **Quay lại / Về Reels**: nút ← và ⌂ trong menu nút nổi góc dưới phải, menu Xem →
  Quay lại / Về Reels, hoặc Alt+← / Alt+Home. Về Reels tải lại sạch
  trang /reel/ từ đầu (dọn giao diện lạ, giữ đăng nhập + cài đặt).
  Bấm tên/avatar người đăng không còn nhảy sang trang cá nhân.
- **Luôn nổi trên cùng** (menu Xem, Ctrl+T): ghim app trên màn hình,
  chuyển sang cửa sổ khác app vẫn nổi.
- **Bình luận**: bấm icon bình luận của video để mở khung bình luận xem
  như thường, đóng bằng nút X của Facebook.
- **Ẩn mô tả video** (menu Xem, Ctrl+D): giấu tên người đăng/caption/
  hashtag cho màn hình sạch.
- **Ẩn nút tương tác** (menu Xem, Ctrl+Shift+H): chế độ sạch — giấu cột
  like/bình luận/chia sẻ và nút lên/xuống của Facebook, chỉ còn video;
  kết hợp được với ẩn mô tả. Muốn xem bình luận thì tắt tùy chọn này.
- **Tự lướt video tiếp theo** (menu Xem, Ctrl+Shift+N): phát hết video
  đang xem thì tự cuộn sang video kế (kể cả khi Facebook tự phát lại
  video cũ).
- **Video lấp đầy cửa sổ**: kéo cửa sổ ngang/dọc, hẹp hay thấp, hình
  video luôn phóng to tối đa theo khung cửa sổ mà vẫn giữ tỷ lệ gốc.
- **Nút mời cafe** 🎁 góc dưới trái: mở https://donate.so1.asia bằng
  trình duyệt mặc định; bật/tắt ở menu Xem → Hiện nút mời cafe.
- **Tốc độ phát** (menu Xem → Tốc độ phát, phím < >): 0.5×, 0.75×, 1×,
  1.25×, 1.5×, 2×; áp cho video đang xem và video tiếp theo, nhớ lựa chọn.
- **Chụp khung hình** (menu Xem, Ctrl+Shift+S): lưu PNG khung video đang
  phát vào thư mục lưu đã chọn (mặc định Pictures). Nếu Facebook chặn đọc khung video (canvas
  cross-origin) app sẽ báo lỗi rõ thay vì lưu ảnh hỏng.
- **Copy link reel đang xem** (menu Xem, Ctrl+Shift+C).
- **Đánh dấu/lưu video để xem lại**: nút ⭐ trong menu nút nổi góc dưới
  phải, menu Xem → Đánh dấu video này, hoặc Ctrl+B — lưu link reel +
  tên người đăng/mô tả ngắn + thời gian vào file local của app, trùng
  link thì báo đã lưu. Menu Xem → **Video đã đánh dấu…** (hoặc nút 🔖
  trong menu nút nổi) mở panel danh sách: bấm vào xem lại, 🗑 xóa từng
  mục, xóa tất cả có hỏi xác nhận. **Xuất/Nhập danh sách đánh dấu**
  (menu Xem) ra file JSON hoặc HTML bookmark để mang sang máy khác.
- **Âm thanh**: nút loa 🔇/🔊 trong menu nút nổi góc dưới phải (hoặc
  phím M) bật/tắt tiếng video đang xem; **Ctrl+↑/Ctrl+↓** tăng/giảm âm
  lượng (hiện phần trăm, nhớ mức đã chọn); nút loa gốc của Facebook ở góc
  trên phải video vẫn bấm được như thường.
- **Tải video**: nút tải gắn ở góc trên phải từng video (dưới nút loa của
  Facebook), nút ⬇ trong menu nút nổi góc dưới phải, menu Xem → Tải video đang xem, hoặc Ctrl+S. Cơ chế lấy từ
  userscript **Facebook Media Downloader** của TungLV: ưu tiên bản **HD**
  qua GraphQL của Facebook bằng phiên đăng nhập sẵn trong app, không lấy
  được thì fallback URL trực tiếp của player; file
  `facebook-video-<id>.mp4` tải thẳng về thư mục lưu đã chọn (mặc định
  **Download**; đổi tại menu **Xem → Thư mục lưu video…**, app nhớ lựa
  chọn; tải chạy ngầm, không hiện cửa sổ console). Không dùng
  yt-dlp, không lưu cookie/mật khẩu. Lưu ý: Facebook có thể đổi `doc_id`
  GraphQL trong tương lai, khi đó bản HD có thể ngừng lấy được cho tới khi
  cập nhật `GRAPHQL_DOC_ID` trong `src-tauri/src/inject.js`.
- **Nút nổi góc dưới phải**: một nút tròn đỏ duy nhất, bấm vào sổ dọc
  các nút con kèm nhãn (Quay lại, Về Reels, loa, Tải video, Xoay
  ngang/dọc, Toàn màn hình); bấm lại hoặc bấm ra ngoài thì thu gọn.
- Phím tắt khác: ↑/↓ hoặc J/K chuyển video · Space tạm dừng/phát · M tắt
  tiếng · < > tốc độ phát · Ctrl+↑/Ctrl+↓ âm lượng · R tải lại.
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

## Bản Android (thử nghiệm)

Cùng code Rust/inject với bản Windows (logic ở `src-tauri/src/lib.rs`),
package `asia.so1.vnreel`, minSdk 24. Workflow
`.github/workflows/android.yml` build APK debug arm64
(`VN-Reel-android.apk`, ký debug key, cài test trực tiếp) trên GitHub
Actions: sinh project `src-tauri/gen/android` bằng `tauri android init`
nếu chưa có, đính APK vào draft release cùng version. Bản thử này chủ
yếu để kiểm tra đăng nhập Facebook trong WebView Android — Facebook có
thể chặn WebView của app.

## Khi Facebook đổi giao diện

Phần giấu giao diện thừa nằm ở `src-tauri/src/inject.js` (CSS + selector).
Nếu thanh điều hướng/cột bên hiện lại, sửa selector trong file đó rồi build lại;
script viết phòng thủ nên selector trượt không làm vỡ trang.

Copyright TungTQ — https://so1.asia — giấy phép MIT.
