// VN Reel — script tiêm vào facebook.com/reel/
// Mục tiêu: chỉ còn khung video. Mọi selector đều phòng thủ nhiều lớp;
// selector trượt thì trang vẫn chạy bình thường, không vỡ.
// Facebook đổi giao diện thì sửa file này (xem README).
(function () {
  if (window.__vnReel) return;
  window.__vnReel = true;

  var settings = window.__vnReelSettings ||
    { hideDescription: false, autoNext: false, playbackRate: 1, hideActions: false, volume: 1 };

  var CSS = [
    // Thanh điều hướng trên cùng + cột điều hướng/bạn bè của Facebook.
    // KHÔNG giấu [role="complementary"] bằng CSS nữa vì panel bình luận
    // cũng mang role này — phần đó xử lý bằng JS bên dưới để bình luận
    // vẫn mở xem được.
    '[role="banner"] { display: none !important; }',
    '[role="navigation"] { display: none !important; }',
    // Bỏ khoảng đệm dành cho thanh trên, cho video chiếm hết cửa sổ.
    // Video giữ đúng tỷ lệ gốc mọi khổ (vuông/ngang/dọc): lấp đầy khung
    // chứa của Facebook bằng object-fit: contain, phần thừa là nền đen
    // căn giữa. KHÔNG ép height:100vh lên thẻ video — khung chứa của
    // Facebook hẹp/thấp hơn cửa sổ sẽ làm video vuông bị co méo (bố test
    // 0.2.1). Fullscreen video dọc vẫn cao hết màn hình vì khung chứa
    // của Reels cao 100vh.
    'html, body { background: #000 !important; height: 100% !important; }',
    'body { padding-top: 0 !important; margin-top: 0 !important; }',
    '[role="main"] { margin: 0 !important; padding: 0 !important; width: 100vw !important; min-height: 100vh !important; background: #000 !important; }',
    'video { object-fit: contain !important; background: #000 !important; ' +
      'width: 100% !important; height: 100% !important; ' +
      'max-width: 100vw !important; max-height: 100vh !important; }',
    // Ẩn mô tả video (bật/tắt từ menu Xem): tên người đăng/caption/hashtag
    // được JS đánh dấu data-vnreel-desc.
    'html.vnreel-hide-desc [data-vnreel-desc="1"] { display: none !important; }',
    // Chế độ sạch (bật/tắt từ menu Xem): giấu cột like/bình luận/chia sẻ
    // + nút lên/xuống của Facebook, JS đánh dấu data-vnreel-actions.
    'html.vnreel-hide-actions [data-vnreel-actions="1"] { display: none !important; }',
    // Panel bình luận khi mở: hiện dạng cột phải trên nền tối, đóng được
    // bằng nút X của Facebook như thường.
    '[data-vnreel-comments="1"] { display: block !important; visibility: visible !important; opacity: 1 !important; z-index: 2147483000 !important; background: #242526 !important; color: #e4e6eb !important; }',
    '[role="dialog"] { z-index: 2147483000 !important; }',
    // Ẩn thanh cuộn cho gọn
    '::-webkit-scrollbar { width: 0 !important; height: 0 !important; }',
    // Nút loa gốc của Facebook (góc trên phải video) phải luôn bấm được:
    // không lớp phủ nào của app được chặn pointer-events của nó.
    '[aria-label*="tiếng" i], [aria-label*="mute" i], [aria-label*="unmute" i], [aria-label*="sound" i] { pointer-events: auto !important; }',
    // Nút tải gắn trên từng video (cơ chế Facebook Media Downloader của TungLV).
    // Đặt DƯỚI nút loa gốc của Facebook (top:64px) — để top:10px là che
    // đúng nút bật/tắt âm thanh, bố test 0.2.0 báo không bấm được loa.
    '.fbmd-download-btn { position:absolute !important; top:64px !important; right:10px !important; z-index:2147483647 !important; width:42px !important; height:42px !important; min-width:42px !important; min-height:42px !important; display:flex !important; align-items:center !important; justify-content:center !important; padding:0 !important; margin:0 !important; border:1px solid rgba(255,255,255,.18) !important; border-radius:10px !important; background:rgba(0,0,0,.55) !important; box-shadow:0 6px 18px rgba(0,0,0,.30) !important; backdrop-filter:blur(8px); color:#fff !important; cursor:pointer !important; opacity:.92 !important; transition:transform .15s ease, background .15s ease, opacity .15s ease !important; }',
    '.fbmd-download-btn:hover { background:rgba(0,0,0,.82) !important; opacity:1 !important; transform:scale(1.07); }',
    '.fbmd-download-btn:active { transform:scale(.94); }',
    '.fbmd-download-btn svg { width:22px !important; height:22px !important; display:block !important; pointer-events:none !important; }',
    '.fbmd-download-btn.is-loading { opacity:.70 !important; cursor:wait !important; pointer-events:none !important; }',
    '.fbmd-download-btn.is-loading svg { animation:fbmd-spin .8s linear infinite; }',
    '.fbmd-download-btn.is-success { background:rgba(34,197,94,.85) !important; }',
    '.fbmd-download-btn.is-error { background:rgba(239,68,68,.88) !important; }',
    '@keyframes fbmd-spin { to { transform:rotate(360deg); } }'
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
    document.documentElement.classList.toggle('vnreel-hide-actions', !!settings.hideActions);
    if (settings.hideDescription) markDescriptions();
    if (settings.hideActions) markActions();
    applyPlaybackRate();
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

  // Chế độ sạch: đánh dấu cột nút tương tác bên phải video (like/bình
  // luận/chia sẻ kèm số đếm) và nút lên/xuống của Facebook ở mép phải.
  // Không đụng nút tải của app, thanh công cụ nổi, hay nút loa.
  function markActions() {
    var v = currentVideo();
    if (!v) return;
    var vr = v.getBoundingClientRect();
    var labels = /^(thích|like|bình luận|comment|chia sẻ|share|video tiếp theo|next video|video trước|previous video|tiếp theo|next|trước|previous)/i;
    document.querySelectorAll('[role="button"], button, a[href]').forEach(function (el) {
      if (el.closest('#vn-reel-tools') || el.classList.contains('fbmd-download-btn')) return;
      var r = el.getBoundingClientRect();
      if (!r.width || !r.height || r.width > 90 || r.height > 110) return;
      if (r.left < vr.right - 30 || r.bottom < 0 || r.top > innerHeight) return;
      var label = (el.getAttribute('aria-label') || '').trim();
      var isAction = labels.test(label);
      var isNav = r.left > innerWidth - 90 &&
        r.top > innerHeight * 0.3 && r.top < innerHeight * 0.75 &&
        !!el.querySelector('svg');
      if (!isAction && !isNav) return;
      var node = el;
      for (var up = 0; up < 3 && node.parentElement; up++) {
        var p = node.parentElement;
        var pr = p.getBoundingClientRect();
        if (pr.width <= 90 && pr.height <= 130 && pr.left >= vr.right - 30) node = p;
        else break;
      }
      node.setAttribute('data-vnreel-actions', '1');
    });
  }

  // Tốc độ phát (menu Xem → Tốc độ phát, phím < >): áp cho mọi video,
  // tick() áp lại liên tục nên video tiếp theo cũng giữ tốc độ đã chọn.
  var RATES = [0.5, 0.75, 1, 1.25, 1.5, 2];
  function applyPlaybackRate() {
    var r = settings.playbackRate || 1;
    document.querySelectorAll('video').forEach(function (v) {
      if (Math.abs(v.playbackRate - r) > 0.01) v.playbackRate = r;
    });
  }

  // Ép tỷ lệ gốc bằng inline style !important (thắng cả style Facebook
  // gắn trực tiếp lên thẻ video): contain + lấp đầy khung chứa, không
  // ép chiều cao theo cửa sổ. tick() gọi liên tục nên video mới cũng đúng.
  function fixVideoRatio() {
    document.querySelectorAll('video').forEach(function (v) {
      v.style.setProperty('object-fit', 'contain', 'important');
      v.style.setProperty('width', '100%', 'important');
      v.style.setProperty('height', '100%', 'important');
      v.style.setProperty('max-width', '100vw', 'important');
      v.style.setProperty('max-height', '100vh', 'important');
      v.style.setProperty('background', '#000', 'important');
    });
  }
  function stepRate(dir) {
    var cur = settings.playbackRate || 1;
    var idx = 0, best = 1e9;
    RATES.forEach(function (r, i) {
      var d = Math.abs(r - cur);
      if (d < best) { best = d; idx = i; }
    });
    idx = Math.max(0, Math.min(RATES.length - 1, idx + dir));
    settings.playbackRate = RATES[idx];
    applyPlaybackRate();
    location.href = 'https://vn-reel.invalid/speed?rate=' + RATES[idx];
    window.__vnReelToast('Tốc độ phát: ' + RATES[idx] + '×');
  }

  // Âm lượng Ctrl+↑/Ctrl+↓ (↑/↓ thường để chuyển video). Mức đã chọn
  // được nhớ và áp cho video tiếp theo; chỉ tự bật tiếng khi bố đã
  // chỉnh âm lượng trong phiên này, tránh video đầu tiên nổ tiếng.
  var volumeAdjusted = false;
  var lastVolumeKey = '';
  function adjustVolume(dir) {
    var v = currentVideo();
    if (!v) { window.__vnReelToast('Không thấy video đang xem.'); return; }
    var vol = Math.max(0, Math.min(1,
      Math.round(((v.muted ? 0 : v.volume) + dir * 0.1) * 10) / 10));
    v.volume = vol;
    v.muted = vol === 0;
    settings.volume = vol;
    volumeAdjusted = true;
    location.href = 'https://vn-reel.invalid/volume?value=' + vol;
    window.__vnReelToast('Âm lượng: ' + Math.round(vol * 100) + '%');
    updateMuteButton();
  }
  function applyVolumeToNewVideo() {
    var v = currentVideo();
    if (!v || typeof settings.volume !== 'number') return;
    var key = v.currentSrc || '';
    if (!key || key === lastVolumeKey) return;
    lastVolumeKey = key;
    v.volume = settings.volume;
    if (volumeAdjusted && settings.volume > 0) v.muted = false;
  }

  // Chụp khung hình (menu Xem, Ctrl+Shift+S): vẽ khung video hiện tại
  // lên canvas, xuất PNG, gửi từng đoạn về Rust qua host nội bộ để lưu
  // vào thư mục Pictures (URL điều hướng không chứa nổi cả ảnh).
  // Video cross-origin làm canvas "tainted" thì báo lỗi rõ, không crash.
  var capturing = false;
  window.__vnReelCaptureFrame = function () {
    if (capturing) return;
    var v = currentVideo();
    if (!v || !v.videoWidth || !v.videoHeight) {
      window.__vnReelToast('Không thấy video đang phát để chụp khung hình.');
      return;
    }
    capturing = true;
    try {
      var canvas = document.createElement('canvas');
      canvas.width = v.videoWidth;
      canvas.height = v.videoHeight;
      canvas.getContext('2d').drawImage(v, 0, 0);
      var data = canvas.toDataURL('image/png'); // ném lỗi nếu canvas tainted
      var b64 = data.split(',')[1] || '';
      if (!b64) throw new Error('ảnh rỗng');
      var id = String(Date.now());
      var size = 24000;
      var total = Math.ceil(b64.length / size);
      window.__vnReelToast('Đang lưu khung hình…');
      var i = 0;
      (function sendChunk() {
        if (i >= total) { capturing = false; return; }
        var chunk = b64.slice(i * size, (i + 1) * size);
        location.href = 'https://vn-reel.invalid/capture-chunk?id=' + id +
          '&i=' + i + '&n=' + total + '&data=' + encodeURIComponent(chunk);
        i++;
        setTimeout(sendChunk, 25);
      })();
    } catch (e) {
      capturing = false;
      window.__vnReelToast('Không chụp được khung hình: Facebook chặn đọc khung video (canvas cross-origin).');
    }
  };

  // Copy link reel đang xem (menu Xem, Ctrl+Shift+C).
  window.__vnReelCopyLink = function () {
    var v = currentVideo();
    var id = v ? getVideoId(v) : '';
    var url = id ? 'https://www.facebook.com/reel/' + id + '/' : location.href;
    function fallback() {
      location.href = 'https://vn-reel.invalid/copy?text=' + encodeURIComponent(url);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () {
        window.__vnReelToast('Đã copy link reel.');
      }, fallback);
    } else {
      fallback();
    }
  };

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

  // Ctrl+S / nút nổi ⬇: tải video đang phát trong khung nhìn bằng cùng
  // cơ chế nút tải trên video (Facebook Media Downloader).
  window.__vnReelDownloadCurrent = function () {
    var v = currentVideo();
    if (!v) { window.__vnReelToast('Không thấy video đang xem để tải.'); return; }
    scanVideos();
    var btn = videoButtons.get(v);
    if (btn) { handleDownload(btn, v); }
    else { handleDownload(null, v); }
  };

  function control(action) {
    location.href = 'https://vn-reel.invalid/' + action;
  }

  // Nút loa riêng của app trong thanh công cụ nổi: đường dự phòng chắc
  // chắn bấm được kể cả khi nút loa gốc của Facebook bị lớp phủ che
  // hoặc Facebook đổi vị trí nút. Icon đồng bộ theo trạng thái video
  // đang xem trong tick().
  function updateMuteButton() {
    var b = document.getElementById('vn-reel-mute-btn');
    if (!b) return;
    var v = currentVideo();
    var muted = !v || v.muted || v.volume === 0;
    b.textContent = muted ? '\uD83D\uDD07' : '\uD83D\uDD0A';
    b.title = muted ? 'Bật âm thanh (M)' : 'Tắt âm thanh (M)';
  }
  function toggleMute() {
    var v = currentVideo();
    if (!v) { window.__vnReelToast('Không thấy video đang xem.'); return; }
    v.muted = !v.muted;
    if (!v.muted && v.volume === 0) v.volume = 1;
    updateMuteButton();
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
     ['\uD83D\uDD07', 'Bật âm thanh (M)', toggleMute, 'vn-reel-mute-btn'],
     ['\u2B07', 'Tải video đang xem (Ctrl+S)', function () { window.__vnReelDownloadCurrent(); }],
     ['\u27F3', 'Xoay ngang/dọc (Ctrl+O)', function () { control('rotate'); }],
     ['\u26F6', 'Toàn màn hình (F / F11)', function () { control('fullscreen'); }]]
    .forEach(function (cfg) {
      var b = document.createElement('button');
      if (cfg[3]) b.id = cfg[3];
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
    updateMuteButton();
    scanVideos();
    guardPath();
    cleanupColumns();
    if (settings.hideDescription) markDescriptions();
    if (settings.hideActions) markActions();
    applyPlaybackRate();
    fixVideoRatio();
    applyVolumeToNewVideo();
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
    if ((e.ctrlKey || e.metaKey) && e.key === 'ArrowUp') {
      e.preventDefault(); adjustVolume(1); return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key === 'ArrowDown') {
      e.preventDefault(); adjustVolume(-1); return;
    }
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'S' || e.key === 's')) {
      e.preventDefault(); window.__vnReelCaptureFrame(); return;
    }
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'C' || e.key === 'c')) {
      e.preventDefault(); window.__vnReelCopyLink(); return;
    }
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
        e.preventDefault(); toggleMute();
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
      case '<': case ',':
        e.preventDefault(); stepRate(-1); break;
      case '>': case '.':
        e.preventDefault(); stepRate(1); break;
    }
  }, true);

  // =========================================================
  // Tải video — cơ chế Facebook Media Downloader v2.0.0 của TungLV
  // (userscript tools.so1.asia), tích hợp thẳng vào inject chạy trong
  // trang Facebook bằng phiên đăng nhập sẵn của app. Không dùng yt-dlp.
  // Ưu tiên bản HD qua GraphQL, fallback URL trực tiếp của player.
  // File được gửi về Rust qua host nội bộ vn-reel.invalid để tải xuống
  // thư mục Download (thay GM_download của userscript).
  // =========================================================
  var GRAPHQL_DOC_ID = '5279476072161634'; // Facebook có thể đổi ID này
  var processedVideos = new WeakSet();
  var videoButtons = new WeakMap();
  var pendingButton = null;

  var ICON_DOWNLOAD = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"></path><path d="m7 10 5 5 5-5"></path><path d="M5 21h14"></path></svg>';
  var ICON_LOADING = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 12a9 9 0 1 1-6.2-8.56"></path></svg>';
  var ICON_SUCCESS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 4 4L19 6"></path></svg>';
  var ICON_ERROR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12"></path><path d="M18 6 6 18"></path></svg>';

  function isHttpUrl(url) { return typeof url === 'string' && /^https?:\/\//i.test(url); }
  function isBlobUrl(url) { return typeof url === 'string' && /^blob:/i.test(url); }
  function sanitizeFilename(name) {
    return String(name || 'facebook-video.mp4')
      .replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, ' ').trim().slice(0, 180);
  }

  function extractIdFromUrl(url) {
    if (!url) return '';
    var patterns = [/\/reel\/(\d+)/i, /\/videos\/(\d+)/i, /\/watch\/?\?.*?[?&]v=(\d+)/i,
      /[?&]v=(\d+)/i, /[?&]video_id=(\d+)/i, /[?&]story_fbid=(\d+)/i,
      /\/stories\/[^/]+\/(\d+)/i];
    for (var i = 0; i < patterns.length; i++) {
      var m = String(url).match(patterns[i]);
      if (m && m[1]) return m[1];
    }
    return '';
  }
  function findVideoIdFromLinks(video) {
    var root = video.closest('[role="dialog"]') || video.closest('article') ||
      video.parentElement || document;
    if (!root || !root.querySelectorAll) return '';
    var links = root.querySelectorAll('a[href]');
    for (var i = 0; i < links.length; i++) {
      var id = extractIdFromUrl(links[i].href);
      if (id) return id;
    }
    return '';
  }
  function deepFindVideoId(root) {
    if (!root || typeof root !== 'object') return '';
    var queue = [{ value: root, depth: 0 }];
    var visited = new WeakSet();
    var count = 0;
    while (queue.length && count < 500) {
      count++;
      var item = queue.shift();
      var value = item.value, depth = item.depth;
      if (!value || typeof value !== 'object' || visited.has(value)) continue;
      visited.add(value);
      try {
        var candidateKeys = ['videoID', 'videoId', 'video_id', '__id'];
        for (var i = 0; i < candidateKeys.length; i++) {
          var candidate = value[candidateKeys[i]];
          if (candidate && /^\d{8,}$/.test(String(candidate))) return String(candidate);
        }
        if (value.id && /^\d{8,}$/.test(String(value.id)) &&
            (value.playable_url || value.playable_url_quality_hd || value.videoOwner ||
             value.videoDeliveryResponseFragment || value.creation_story)) {
          return String(value.id);
        }
        if (depth >= 5) continue;
        var entries = Object.entries(value);
        for (var j = 0; j < entries.length; j++) {
          var key = entries[j][0], child = entries[j][1];
          if (key === 'return' || key === 'child' || key === 'sibling' || key === 'stateNode') continue;
          if (child && typeof child === 'object') queue.push({ value: child, depth: depth + 1 });
        }
      } catch (e) { /* bỏ qua */ }
    }
    return '';
  }
  function findVideoIdFromReact(video) {
    try {
      var keys = Object.keys(video).filter(function (key) {
        return key.startsWith('__reactProps$') || key.startsWith('__reactFiber$');
      });
      for (var i = 0; i < keys.length; i++) {
        var result = deepFindVideoId(video[keys[i]]);
        if (result) return result;
      }
    } catch (e) { /* bỏ qua */ }
    return '';
  }
  function getVideoId(video) {
    var methods = [
      function () { return extractIdFromUrl(location.href); },
      function () { return findVideoIdFromLinks(video); },
      function () { return findVideoIdFromReact(video); }
    ];
    for (var i = 0; i < methods.length; i++) {
      try { var r = methods[i](); if (r) return r; } catch (e) { /* bỏ qua */ }
    }
    return '';
  }

  function getDtsgToken() {
    try {
      var data = window.require && window.require('DTSGInitialData');
      if (data && data.token) return data.token;
    } catch (e) { /* fallback dưới */ }
    try {
      var input = document.querySelector('input[name="fb_dtsg"]');
      if (input && input.value) return input.value;
    } catch (e) { /* bỏ qua */ }
    return '';
  }

  function facebookGraphQL(videoId) {
    var token = getDtsgToken();
    if (!token) return Promise.reject(new Error('Không lấy được fb_dtsg.'));
    var variables = {
      UFI2CommentsProvider_commentsKey: 'CometTahoeSidePaneQuery',
      caller: 'CHANNEL_VIEW_FROM_PAGE_TIMELINE',
      displayCommentsContextEnableComment: null,
      displayCommentsContextIsAdPreview: null,
      displayCommentsContextIsAggregatedShare: null,
      displayCommentsContextIsStorySet: null,
      displayCommentsFeedbackContext: null,
      feedbackSource: 41,
      feedLocation: 'TAHOE',
      focusCommentID: null,
      privacySelectorRenderLocation: 'COMET_STREAM',
      renderLocation: 'video_channel',
      scale: window.devicePixelRatio || 1,
      streamChainingSection: false,
      useDefaultActor: true,
      videoChainingContext: null,
      videoID: String(videoId)
    };
    var body = new URLSearchParams();
    body.set('doc_id', GRAPHQL_DOC_ID);
    body.set('variables', JSON.stringify(variables));
    body.set('fb_dtsg', token);
    body.set('server_timestamps', 'true');
    return fetch('https://www.facebook.com/api/graphql/', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: body.toString()
    }).then(function (response) { return response.text(); }).then(function (text) {
      var clean = text.replace(/^for \(;;\);/, '');
      var lines = clean.split('\n').filter(Boolean);
      var json = null;
      for (var i = 0; i < lines.length; i++) {
        try { json = JSON.parse(lines[i]); if (json) break; } catch (e) { /* dòng kế */ }
      }
      if (!json) throw new Error('Không parse được GraphQL response.');
      if (json.errors && json.errors.length) {
        throw new Error((json.errors[0] && json.errors[0].message) || 'Facebook GraphQL error.');
      }
      return json;
    });
  }

  function findPlayableUrl(object) {
    if (!object || typeof object !== 'object') return '';
    var preferred = ['playable_url_quality_hd', 'playable_url',
      'browser_native_hd_url', 'browser_native_sd_url', 'video_url'];
    var queue = [object];
    var visited = new WeakSet();
    var count = 0;
    while (queue.length && count < 1000) {
      count++;
      var item = queue.shift();
      if (!item || typeof item !== 'object' || visited.has(item)) continue;
      visited.add(item);
      for (var i = 0; i < preferred.length; i++) {
        var value = item[preferred[i]];
        if (isHttpUrl(value)) return value;
      }
      try {
        var values = Object.values(item);
        for (var j = 0; j < values.length; j++) {
          if (values[j] && typeof values[j] === 'object') queue.push(values[j]);
        }
      } catch (e) { /* bỏ qua */ }
    }
    return '';
  }

  function resolveVideoUrl(video) {
    var currentSrc = video.currentSrc || video.src || '';
    var videoId = getVideoId(video);
    var tryPlayer = function () {
      if (isHttpUrl(currentSrc)) return { url: currentSrc, videoId: videoId, source: 'currentSrc' };
      if (isBlobUrl(currentSrc)) {
        throw new Error('Player đang dùng blob URL và chưa lấy được URL gốc.');
      }
      throw new Error('Không tìm thấy URL tải video.');
    };
    if (!videoId) return Promise.resolve().then(tryPlayer);
    return facebookGraphQL(videoId).then(function (result) {
      var url = findPlayableUrl(result);
      if (isHttpUrl(url)) return { url: url, videoId: videoId, source: 'graphql' };
      return tryPlayer();
    }).catch(function () { return tryPlayer(); });
  }

  function setButtonState(button, state, title) {
    if (!button) return;
    button.classList.remove('is-loading', 'is-success', 'is-error');
    if (state === 'loading') { button.classList.add('is-loading'); button.innerHTML = ICON_LOADING; }
    else if (state === 'success') { button.classList.add('is-success'); button.innerHTML = ICON_SUCCESS; }
    else if (state === 'error') { button.classList.add('is-error'); button.innerHTML = ICON_ERROR; }
    else { button.innerHTML = ICON_DOWNLOAD; }
    button.title = title || 'Tải video';
    if (state === 'success' || state === 'error') {
      setTimeout(function () { setButtonState(button, 'idle'); }, state === 'success' ? 1800 : 2500);
    }
  }

  // Rust báo kết quả tải thật về để nút đổi trạng thái success/error.
  window.__vnReelDownloadResult = function (status) {
    var button = pendingButton;
    pendingButton = null;
    if (!button) return;
    if (status === 'ok') setButtonState(button, 'success');
    else if (status === 'cancelled') setButtonState(button, 'idle');
    else setButtonState(button, 'error', 'Tải lỗi, thử lại sau');
  };

  function handleDownload(button, video) {
    if (button && button.classList.contains('is-loading')) return Promise.resolve();
    setButtonState(button, 'loading');
    return resolveVideoUrl(video).then(function (result) {
      var filename = sanitizeFilename('facebook-video-' + (result.videoId || Date.now()) + '.mp4');
      pendingButton = button;
      // Gửi URL media + tên file về Rust tải xuống thư mục Download.
      location.href = 'https://vn-reel.invalid/download?url=' +
        encodeURIComponent(result.url) + '&name=' + encodeURIComponent(filename);
      if (!button) window.__vnReelToast('Đang tải video…');
    }).catch(function (error) {
      setButtonState(button, 'error', error && error.message);
      window.__vnReelToast('Tải lỗi: ' + ((error && error.message) || 'không lấy được URL video'));
    });
  }

  function findVideoContainer(video) {
    var dialog = video.closest('[role="dialog"]');
    var article = video.closest('article');
    var boundary = dialog || article;
    var vr = video.getBoundingClientRect();
    var parent = video.parentElement;
    var fallback = parent;
    for (var i = 0; i < 6 && parent; i++) {
      var rect = parent.getBoundingClientRect();
      if (rect.width >= vr.width * 0.7 && rect.height >= vr.height * 0.7 &&
          rect.width <= vr.width * 1.35 + 40 && rect.height <= vr.height * 1.35 + 40) {
        return parent;
      }
      if (boundary && parent === boundary) break;
      parent = parent.parentElement;
    }
    return fallback || boundary || null;
  }

  function createDownloadButton(video) {
    var host = findVideoContainer(video);
    if (!host) return;
    var existing = host.querySelector(':scope > .fbmd-download-btn');
    if (existing) { videoButtons.set(video, existing); return; }
    try {
      if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    } catch (e) { /* bỏ qua */ }
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'fbmd-download-btn';
    button.title = 'Tải video';
    button.setAttribute('aria-label', 'Tải video Facebook');
    button.innerHTML = ICON_DOWNLOAD;
    button.addEventListener('click', function (event) {
      event.preventDefault();
      event.stopPropagation();
      handleDownload(button, video);
    }, true);
    host.appendChild(button);
    videoButtons.set(video, button);
  }

  function scanVideos() {
    if (location.pathname.startsWith('/login') ||
        location.pathname.startsWith('/checkpoint') ||
        location.pathname.startsWith('/two_step_verification')) return;
    document.querySelectorAll('video').forEach(function (video) {
      var btn = videoButtons.get(video);
      if (processedVideos.has(video) && btn && btn.isConnected) return;
      processedVideos.add(video);
      createDownloadButton(video);
    });
  }
  try {
    new MutationObserver(function () { scanVideos(); })
      .observe(document.documentElement, { childList: true, subtree: true });
  } catch (e) { /* tick() vẫn quét định kỳ */ }
})();
