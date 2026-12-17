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

  // Chỉ ở lại Reels + trang đăng nhập/bảo mật. Bấm tên/avatar người đăng
  // hay bất kỳ link trang cá nhân/Page nào cũng bị chặn, không nhảy đi.
  function pathAllowed(p) {
    return p === '/' || p.startsWith('/reel') || p.startsWith('/login') ||
      p.startsWith('/checkpoint') || p.startsWith('/two_step_verification') ||
      p.startsWith('/recover') || p.startsWith('/reg');
  }
  var bouncing = false;
  function guardPath() {
    if (bouncing || pathAllowed(location.pathname)) return;
    bouncing = true;
    location.replace('https://www.facebook.com/reel/');
  }
  // Chặn click link Facebook ngoài danh sách cho phép (trang cá nhân,
  // /profile.php, /people/, /watch, /groups, feed...).
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    var u;
    try { u = new URL(a.href, location.href); } catch (err) { return; }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return;
    var host = u.hostname;
    if (host !== 'facebook.com' && !host.endsWith('.facebook.com')) return; // link ngoài: Rust mở trình duyệt hệ thống
    if (pathAllowed(u.pathname)) return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
  }, true);
  // Facebook chuyển trang kiểu SPA (pushState) không qua on_navigation của
  // Rust nên phải gác ở đây: lạc khỏi /reel/ là kéo về ngay.
  ['pushState', 'replaceState'].forEach(function (m) {
    var orig = history[m];
    history[m] = function () {
      var r = orig.apply(this, arguments);
      setTimeout(guardPath, 0);
      return r;
    };
  });
  window.addEventListener('popstate', function () { setTimeout(guardPath, 0); });
  setInterval(guardPath, 700);

  function goBack() {
    if (history.length > 1) { history.back(); setTimeout(guardPath, 300); }
    else location.href = 'https://www.facebook.com/reel/';
  }
  function goHome() { location.href = 'https://www.facebook.com/reel/'; }

  // Facebook render lại liên tục (SPA) nên duy trì style bằng observer.
  function watch() {
    ensureStyle();
    ensureButtons();
    guardPath();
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
    // Hiện nút ở mọi trang Facebook (trừ đăng nhập/bảo mật) để lỡ lạc
    // sang trang cá nhân vẫn có đường Back/Home thoát ra.
    if (location.pathname.startsWith('/login') ||
        location.pathname.startsWith('/checkpoint') ||
        location.pathname.startsWith('/two_step_verification')) return;
    if (document.getElementById('vn-reel-tools')) return;
    if (!document.body) return;
    var box = document.createElement('div');
    box.id = 'vn-reel-tools';
    box.style.cssText = 'position:fixed;right:14px;bottom:14px;z-index:2147483647;' +
      'display:flex;gap:8px;opacity:.35;transition:opacity .2s;';
    box.onmouseenter = function () { box.style.opacity = '1'; };
    box.onmouseleave = function () { box.style.opacity = '.35'; };
    [['\u2190', 'Quay lại (Alt+\u2190)', goBack],
     ['\u2302', 'Về Reels (Alt+Home)', goHome],
     ['\u27F3', 'Xoay ngang/dọc (Ctrl+O)', function () { control('rotate'); }],
     ['\u26F6', 'Toàn màn hình (F / F11)', function () { control('fullscreen'); }]]
    .forEach(function (cfg) {
      var b = document.createElement('button');
      b.textContent = cfg[0];
      b.title = cfg[1];
      b.style.cssText = 'width:44px;height:44px;border-radius:50%;border:0;' +
        'background:rgba(220,38,38,.92);color:#fff;font-size:20px;cursor:pointer;' +
        'box-shadow:0 2px 8px rgba(0,0,0,.45);';
      b.onclick = function (e) { e.preventDefault(); e.stopPropagation(); cfg[2](); };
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
    if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); goBack(); return; }
    if (e.altKey && e.key === 'Home') { e.preventDefault(); goHome(); return; }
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
