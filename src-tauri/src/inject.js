// VN Reel — script tiêm vào facebook.com/reel/
// Mục tiêu: chỉ còn khung video. Mọi selector đều phòng thủ nhiều lớp;
// selector trượt thì trang vẫn chạy bình thường, không vỡ.
// Facebook đổi giao diện thì sửa file này (xem README).
(function () {
  if (window.__vnReel) return;
  window.__vnReel = true;

  var CSS = [
    // Thanh điều hướng trên cùng của Facebook
    '[role="banner"] { display: none !important; }',
    // Cột trái / phải (điều hướng, bạn bè, quảng cáo)
    '[role="navigation"] { display: none !important; }',
    '[role="complementary"] { display: none !important; }',
    // Bỏ khoảng đệm dành cho thanh trên, cho video chiếm hết cửa sổ.
    // Cửa sổ ngang/fullscreen: khung giãn hết chiều ngang, video dọc
    // căn giữa trên nền đen, giữ nguyên tỷ lệ (không méo/cắt hình).
    'html, body { background: #000 !important; height: 100% !important; }',
    'body { padding-top: 0 !important; margin-top: 0 !important; }',
    '[role="main"] { margin: 0 !important; padding: 0 !important; width: 100vw !important; min-height: 100vh !important; background: #000 !important; }',
    'video { object-fit: contain !important; background: #000 !important; max-height: 100vh !important; }',
    // Ẩn thanh cuộn cho gọn
    '::-webkit-scrollbar { width: 0 !important; height: 0 !important; }'
  ].join('\n');

  function ensureStyle() {
    if (document.getElementById('vn-reel-style')) return;
    var s = document.createElement('style');
    s.id = 'vn-reel-style';
    s.textContent = CSS;
    (document.head || document.documentElement).appendChild(s);
  }

  // Facebook render lại liên tục (SPA) nên duy trì style bằng observer.
  function watch() {
    ensureStyle();
    ensureButtons();
    try {
      new MutationObserver(function () { ensureStyle(); ensureButtons(); })
        .observe(document.documentElement, { childList: true, subtree: false });
    } catch (e) { /* bỏ qua, CSS tĩnh vẫn áp */ }
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', watch);
  } else {
    watch();
  }

  // Nút nổi xoay ngang/dọc + toàn màn hình. Bấm nút = điều hướng tới host
  // nội bộ vn-reel.invalid, Rust chặn và xử lý (không cấp IPC cho trang web).
  function control(action) {
    location.href = 'https://vn-reel.invalid/' + action;
  }
  function ensureButtons() {
    if (!location.pathname.startsWith('/reel')) return;
    if (document.getElementById('vn-reel-tools')) return;
    if (!document.body) return;
    var box = document.createElement('div');
    box.id = 'vn-reel-tools';
    box.style.cssText = 'position:fixed;right:14px;bottom:14px;z-index:2147483647;' +
      'display:flex;gap:8px;opacity:.35;transition:opacity .2s;';
    box.onmouseenter = function () { box.style.opacity = '1'; };
    box.onmouseleave = function () { box.style.opacity = '.35'; };
    [['\u27F3', 'Xoay ngang/dọc (Ctrl+O)', 'rotate'],
     ['\u26F6', 'Toàn màn hình (F / F11)', 'fullscreen']].forEach(function (cfg) {
      var b = document.createElement('button');
      b.textContent = cfg[0];
      b.title = cfg[1];
      b.style.cssText = 'width:44px;height:44px;border-radius:50%;border:0;' +
        'background:rgba(220,38,38,.92);color:#fff;font-size:20px;cursor:pointer;' +
        'box-shadow:0 2px 8px rgba(0,0,0,.45);';
      b.onclick = function (e) { e.preventDefault(); e.stopPropagation(); control(cfg[2]); };
      box.appendChild(b);
    });
    document.body.appendChild(box);
  }

  function currentVideo() {
    var vids = Array.prototype.slice.call(document.querySelectorAll('video'));
    if (!vids.length) return null;
    var best = null, bestScore = -1;
    vids.forEach(function (v) {
      var r = v.getBoundingClientRect();
      var visible = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
      var score = visible * r.width;
      if (score > bestScore) { bestScore = score; best = v; }
    });
    return best;
  }

  function scrollByPage(dir) {
    // Reels cuộn theo từng video; cuộn đúng một chiều cao màn hình.
    var scroller = document.scrollingElement || document.documentElement;
    scroller.scrollBy({ top: dir * innerHeight, behavior: 'smooth' });
  }

  document.addEventListener('keydown', function (e) {
    var t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return; // Ctrl+T... để menu/Rust xử lý
    var v;
    switch (e.key) {
      case 'ArrowDown': case 'j': case 'J':
        e.preventDefault(); scrollByPage(1); break;
      case 'ArrowUp': case 'k': case 'K':
        e.preventDefault(); scrollByPage(-1); break;
      case ' ':
        v = currentVideo();
        if (v) { e.preventDefault(); v.paused ? v.play() : v.pause(); }
        break;
      case 'm': case 'M':
        v = currentVideo();
        if (v) { e.preventDefault(); v.muted = !v.muted; }
        break;
      case 'f': case 'F':
        // Fullscreen thật của cửa sổ Tauri (Rust xử lý), không phải HTML5.
        e.preventDefault();
        control('fullscreen');
        break;
      case 'Escape':
        // Thoát fullscreen nếu đang bật; không preventDefault để Facebook
        // vẫn đóng hộp thoại của nó như thường.
        control('exit-fullscreen');
        break;
      case 'r': case 'R':
        e.preventDefault(); location.reload(); break;
    }
  }, true);
})();
