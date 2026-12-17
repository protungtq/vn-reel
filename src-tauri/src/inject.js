// VN Reel — script tiêm vào facebook.com/reel/
// Mục tiêu: chỉ còn khung video. Mọi selector đều phòng thủ nhiều lớp;
// selector trượt thì trang vẫn chạy bình thường, không vỡ.
// Facebook đổi giao diện thì sửa file này (xem README).
(function () {
  if (window.__vnReel) return;
  window.__vnReel = true;

  var settings = window.__vnReelSettings || { hideDescription: false, autoNext: false };

  var CSS = [
    // Thanh điều hướng trên cùng + cột điều hướng/bạn bè của Facebook.
    // KHÔNG giấu [role="complementary"] bằng CSS nữa vì panel bình luận
    // cũng mang role này — phần đó xử lý bằng JS bên dưới để bình luận
    // vẫn mở xem được.
    '[role="banner"] { display: none !important; }',
    '[role="navigation"] { display: none !important; }',
    // Bỏ khoảng đệm dành cho thanh trên, cho video chiếm hết cửa sổ.
    // Fullscreen/cửa sổ ngang: video dọc cao hết màn hình, căn giữa trên
    // nền đen, giữ nguyên tỷ lệ (object-fit: contain, không méo/cắt).
    'html, body { background: #000 !important; height: 100% !important; }',
    'body { padding-top: 0 !important; margin-top: 0 !important; }',
    '[role="main"] { margin: 0 !important; padding: 0 !important; width: 100vw !important; min-height: 100vh !important; background: #000 !important; }',
    'video { object-fit: contain !important; background: #000 !important; height: 100vh !important; max-height: 100vh !important; }',
    // Ẩn mô tả video (bật/tắt từ menu Xem): tên người đăng/caption/hashtag
    // được JS đánh dấu data-vnreel-desc.
    'html.vnreel-hide-desc [data-vnreel-desc="1"] { display: none !important; }',
    // Panel bình luận khi mở: hiện dạng cột phải trên nền tối, đóng được
    // bằng nút X của Facebook như thường.
    '[data-vnreel-comments="1"] { display: block !important; visibility: visible !important; opacity: 1 !important; z-index: 2147483000 !important; background: #242526 !important; color: #e4e6eb !important; }',
    '[role="dialog"] { z-index: 2147483000 !important; }',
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

  window.__vnReelApplySettings = function (next) {
    if (next) settings = next;
    document.documentElement.classList.toggle('vnreel-hide-desc', !!settings.hideDescription);
    if (settings.hideDescription) markDescriptions();
  };

  window.__vnReelToast = function (msg) {
    var t = document.getElementById('vn-reel-toast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'vn-reel-toast';
      t.style.cssText = 'position:fixed;left:50%;bottom:76px;transform:translateX(-50%);' +
        'z-index:2147483647;background:rgba(20,20,20,.92);color:#fff;padding:10px 16px;' +
        'border-radius:10px;font:14px system-ui,sans-serif;max-width:86vw;text-align:center;' +
        'box-shadow:0 2px 10px rgba(0,0,0,.5);pointer-events:none;transition:opacity .3s;';
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.style.opacity = '1';
    clearTimeout(t.__timer);
    t.__timer = setTimeout(function () { t.style.opacity = '0'; }, 4200);
  };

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
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    var u;
    try { u = new URL(a.href, location.href); } catch (err) { return; }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return;
    var host = u.hostname;
    if (host !== 'facebook.com' && !host.endsWith('.facebook.com')) return;
    if (pathAllowed(u.pathname)) return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
  }, true);
  ['pushState', 'replaceState'].forEach(function (m) {
    var orig = history[m];
    history[m] = function () {
      var r = orig.apply(this, arguments);
      setTimeout(guardPath, 0);
      return r;
    };
  });
  window.addEventListener('popstate', function () { setTimeout(guardPath, 0); });

  function goBack() {
    if (history.length > 1) { history.back(); setTimeout(guardPath, 300); }
    else location.href = 'https://www.facebook.com/reel/';
  }
  function goHome() { location.href = 'https://www.facebook.com/reel/'; }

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

  // Giấu cột trái thừa của trang Reels (chữ "Reels" + icon sao/lưu/trang
  // cá nhân) và cột phải quảng cáo/bạn bè; nhưng panel bình luận thì giữ.
  function cleanupColumns() {
    // Cột trái: tìm tiêu đề "Reels" sát mép trái, leo lên khối cột hẹp cao.
    var heads = document.querySelectorAll('h1, h2, span, div');
    for (var i = 0; i < heads.length; i++) {
      var el = heads[i];
      if (el.childElementCount !== 0 || (el.textContent || '').trim() !== 'Reels') continue;
      var r = el.getBoundingClientRect();
      if (r.left > 220 || r.top > 220) continue;
      var node = el;
      for (var up = 0; up < 6 && node.parentElement; up++) {
        node = node.parentElement;
        var nr = node.getBoundingClientRect();
        if (nr.width > 0 && nr.width <= 300 && nr.height >= innerHeight * 0.5 && nr.left < 60) {
          node.style.setProperty('display', 'none', 'important');
          break;
        }
      }
      break;
    }
    // Complementary: panel bình luận (có ô nhập hoặc chữ Bình luận/Comments)
    // thì hiện; cột quảng cáo/bạn bè còn lại thì giấu.
    document.querySelectorAll('[role="complementary"]').forEach(function (panel) {
      var text = (panel.textContent || '').slice(0, 400);
      var isComments = !!panel.querySelector('[contenteditable="true"], [role="textbox"], textarea') ||
        /bình luận|comments/i.test(text);
      if (isComments) {
        panel.setAttribute('data-vnreel-comments', '1');
        panel.style.removeProperty('display');
      } else {
        panel.removeAttribute('data-vnreel-comments');
        panel.style.setProperty('display', 'none', 'important');
      }
    });
  }

  // Đánh dấu khối mô tả (tên người đăng + caption + hashtag) ở đáy video
  // để tùy chọn "Ẩn mô tả video" giấu đi. Cột nút like/bình luận/chia sẻ
  // nằm bên phải, không bị đánh dấu.
  function markDescriptions() {
    var v = currentVideo();
    if (!v) return;
    var vr = v.getBoundingClientRect();
    document.querySelectorAll('a[href]').forEach(function (a) {
      var u;
      try { u = new URL(a.href, location.href); } catch (e) { return; }
      if (u.hostname !== 'facebook.com' && !u.hostname.endsWith('.facebook.com')) return;
      if (pathAllowed(u.pathname)) return; // link người đăng/Page
      var r = a.getBoundingClientRect();
      // Chỉ khối phủ đáy video (caption), không đụng nơi khác.
      if (r.bottom < vr.bottom - innerHeight * 0.45 || r.top > vr.bottom) return;
      if (r.left > vr.left + vr.width * 0.75) return; // cột nút bên phải
      var node = a;
      for (var up = 0; up < 5 && node.parentElement; up++) {
        node = node.parentElement;
        var nr = node.getBoundingClientRect();
        if (nr.height > 40 && nr.height < innerHeight * 0.5 &&
            nr.width > vr.width * 0.4 && nr.width <= vr.width + 40 &&
            nr.bottom >= vr.bottom - 60) {
          node.setAttribute('data-vnreel-desc', '1');
          break;
        }
      }
    });
  }

  // Tự lướt video tiếp theo khi phát hết (bật/tắt từ menu Xem).
  // Facebook tự loop nên theo dõi currentTime sát cuối + sự kiện ended,
  // có cooldown tránh lướt sớm/lướt đôi.
  var autoNextCooldownUntil = 0;
  var lastAdvancedKey = '';
  function maybeAutoNext() {
    if (!settings.autoNext) return;
    if (Date.now() < autoNextCooldownUntil) return;
    var v = currentVideo();
    if (!v || v.paused || !isFinite(v.duration) || v.duration < 3) return;
    if (v.currentTime < v.duration - 0.4) return;
    var key = (v.currentSrc || '') + '|' + Math.round(v.duration);
    if (key === lastAdvancedKey) return;
    lastAdvancedKey = key;
    autoNextCooldownUntil = Date.now() + 3000;
    scrollByPage(1);
  }
  document.addEventListener('ended', function () { maybeAutoNext(); }, true);

  function scrollByPage(dir) {
    var scroller = document.scrollingElement || document.documentElement;
    scroller.scrollBy({ top: dir * innerHeight, behavior: 'smooth' });
  }

  // Link reel đang xem để tải: ưu tiên URL hiện tại dạng /reel/<id>,
  // không có thì tìm link /reel/<id> gần video đang phát nhất.
  function currentReelUrl() {
    if (/^\/reel\/[^/]+/.test(location.pathname)) return location.href;
    var v = currentVideo();
    var best = null, bestDist = Infinity;
    document.querySelectorAll('a[href*="/reel/"]').forEach(function (a) {
      var r = a.getBoundingClientRect();
      var dist = v ? Math.abs(r.top - v.getBoundingClientRect().top) : Math.abs(r.top);
      if (dist < bestDist) { bestDist = dist; best = a.href; }
    });
    return best || location.href;
  }
  window.__vnReelDownloadCurrent = function () {
    location.href = 'https://vn-reel.invalid/download?url=' +
      encodeURIComponent(currentReelUrl());
  };

  function control(action) {
    location.href = 'https://vn-reel.invalid/' + action;
  }
  function ensureButtons() {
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
     ['\u2B07', 'Tải video đang xem (Ctrl+S)', function () { window.__vnReelDownloadCurrent(); }],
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

  function tick() {
    ensureStyle();
    ensureButtons();
    guardPath();
    cleanupColumns();
    if (settings.hideDescription) markDescriptions();
    maybeAutoNext();
  }
  function watch() {
    window.__vnReelApplySettings(settings);
    tick();
    try {
      new MutationObserver(function () { ensureStyle(); ensureButtons(); })
        .observe(document.documentElement, { childList: true, subtree: false });
    } catch (e) { /* bỏ qua, CSS tĩnh vẫn áp */ }
    setInterval(tick, 800);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', watch);
  } else {
    watch();
  }

  document.addEventListener('keydown', function (e) {
    var t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); goBack(); return; }
    if (e.altKey && e.key === 'Home') { e.preventDefault(); goHome(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return; // Ctrl+T/S/D... để menu/Rust xử lý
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
        e.preventDefault();
        control('fullscreen');
        break;
      case 'Escape':
        control('exit-fullscreen');
        break;
      case 'r': case 'R':
        e.preventDefault(); location.reload(); break;
    }
  }, true);
})();
