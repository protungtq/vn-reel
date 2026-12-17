// VN Reel — script tiêm vào facebook.com/reel/
// Mục tiêu: chỉ còn khung video. Mọi selector đều phòng thủ nhiều lớp;
// selector trượt thì trang vẫn chạy bình thường, không vỡ.
// Facebook đổi giao diện thì sửa file này (xem README).
(function () {
  // Wry tiêm initialization script vào MỌI frame (setOf("*")), kể cả
  // iframe captcha của Meta: không chặn là nút quà/nút gộp/stamp mọc
  // ngay trong khung captcha, CSS mobile nhuộm đen iframe, captcha
  // trắng/trống (ảnh máy thật login5 17/12). Chỉ chạy ở frame chính.
  try { if (window.top !== window.self) return; } catch (e) { return; }
  if (window.__vnReel) return;
  window.__vnReel = true;

  var settings = window.__vnReelSettings ||
    { hideDescription: false, autoNext: false, playbackRate: 1, hideActions: false, volume: 1, showDonate: true };

  // Mobile (Android): giao diện Facebook mobile tự chạy full màn từng
  // video. CSS giãn khung desktop (100vh, stretchVideoFrames, ẩn cột
  // trái...) áp lên mobile làm vỡ layout — video ép thành dải ngang
  // mỏng xếp chồng, header chồng chéo (bố test 17/12). Nên mobile TẮT
  // toàn bộ phần đó, chỉ giữ nút gộp ⋯, nút quà 🎁, nút tải trên video
  // đang xem và đánh dấu. Rust truyền cờ platform chắc chắn nhất;
  // UA/cảm ứng+màn hẹp là dự phòng.
  // Chỉ tin cờ platform của Rust khi đã có: PC màn hình cảm ứng +
  // cửa sổ dọc hẹp từng có nguy cơ bị nhận nhầm mobile qua dự phòng
  // pointer:coarse/màn hẹp, rồi guardPath kéo desktop sang
  // touch.facebook.com. Dự phòng UA chỉ dùng khi Rust không truyền cờ.
  var IS_MOBILE = window.__vnReelPlatform === 'mobile' ||
    (!window.__vnReelPlatform &&
      /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || ''));
  if (IS_MOBILE) document.documentElement.classList.add('vnreel-mobile');
  // Android mở thẳng touch.facebook.com/reel/ (giao diện mobile thật,
  // khảo sát 17/12); desktop giữ www. Mọi điều hướng về nhà/reset/gác
  // đường dẫn đều theo host này, không kéo mobile sang www.
  var REELS_HOME = IS_MOBILE ? 'https://touch.facebook.com/reel/'
    : 'https://www.facebook.com/reel/';
  // Đăng nhập mobile đi thẳng trang login touch trong WebView, không
  // qua nút/deep-link của Facebook (tường đăng nhập bấm không ăn).
  var LOGIN_URL = 'https://www.facebook.com/login/?next=%2Freel%2F';
  // Chẩn đoán nhìn thấy được (bố test máy thật 17/12: bấm Đăng nhập
  // không ăn mà không biết handler có chạy/đúng bản mới không): stamp
  // nhỏ góc dưới trái hiện phiên bản + mốc build + đường dẫn hiện tại,
  // toast khi bấm Đăng nhập. Đổi stamp mỗi lượt sửa đăng nhập.
  // Stamp chẩn đoán login đã gỡ khỏi bản phát hành (login6 xong việc):
  // không hiện mốc build/nav log trên màn hình nữa. Hàm giữ tên để các
  // chỗ gọi cũ thành no-op và dọn phần tử stamp nếu còn sót.
  function ensureBuildStamp() {
    var el = document.getElementById('vn-reel-stamp');
    if (el) el.remove();
  }
  // Mở đăng nhập (login3): cầu vn-reel.invalid/login chết lặng trên
  // máy thật (toast hiện, pathname đứng /reel/) — nhiều khả năng
  // window.navigate() từ thread phụ trong callback on_navigation
  // không ăn trên Android WebView. Cơ chế mới khác hẳn, ba lớp:
  // 1) Nút Đăng nhập của app là thẻ <a> THẬT href LOGIN_URL, KHÔNG
  //    preventDefault — WebView điều hướng tự nhiên như bấm link.
  // 2) Đồng thời gọi Tauri command open_login qua
  //    window.__TAURI__.core.invoke (Rust điều hướng trên main
  //    thread) nếu cầu IPC có mặt.
  // 3) Nút đăng nhập của Facebook (bị intercept) và trường hợp invoke
  //    vắng/lỗi: window.open(LOGIN_URL, '_self'), vẫn đứng yên thì
  //    location.assign(LOGIN_URL).
  // loginState hiện trên stamp để bố chụp lại là biết chết ở đâu:
  // tap → invoke ok / invoke lỗi … / no-invoke → window.open …
  var loginNavAt = 0;
  var loginState = '';
  // login5: chuỗi pathname 3 giây sau bấm + lưu sessionStorage để
  // qua reload cùng origin vẫn thấy có vào /login rồi nảy về không.
  var loginTrace = '';
  try { loginTrace = sessionStorage.getItem('vnreel-login-trace') || ''; } catch (e) {}
  function traceLoginPaths() {
    var seen = [location.pathname], t0 = Date.now();
    var iv = setInterval(function () {
      if (seen[seen.length - 1] !== location.pathname) seen.push(location.pathname);
      loginTrace = seen.join(' → ');
      try { sessionStorage.setItem('vnreel-login-trace', loginTrace); } catch (e) {}
      ensureBuildStamp();
      if (Date.now() - t0 > 3000) clearInterval(iv);
    }, 250);
  }
  function markLoginGrace() {
    try { sessionStorage.setItem('vnreel-login-at', String(Date.now())); } catch (e) {}
    traceLoginPaths();
  }
  function loginGraceActive() {
    try {
      var at = Number(sessionStorage.getItem('vnreel-login-at') || 0);
      return at && Date.now() - at < 60000;
    } catch (e) { return false; }
  }
  function setLoginState(state) {
    loginState = state;
    ensureBuildStamp();
  }
  function invokeOpenLogin() {
    var core = window.__TAURI__ && window.__TAURI__.core;
    if (!core || typeof core.invoke !== 'function') {
      setLoginState('tap → no-invoke');
      return null;
    }
    try {
      var result = core.invoke('open_login');
      if (result && typeof result.then === 'function') {
        return result.then(function () {
          setLoginState('tap → invoke ok');
        }, function (err) {
          setLoginState('tap → invoke lỗi ' +
            String(err && err.message || err).slice(0, 160));
          throw err;
        });
      }
      setLoginState('tap → invoke ok');
      return Promise.resolve();
    } catch (err) {
      setLoginState('tap → invoke lỗi ' +
        String(err && err.message || err).slice(0, 160));
      return Promise.reject(err);
    }
  }
  // Nút <a> của app: chỉ ghi trạng thái + thử invoke, KHÔNG chặn
  // điều hướng tự nhiên của thẻ a.
  function onAppLoginTap() {
    var now = Date.now();
    if (now - loginNavAt < 1500) return;
    loginNavAt = now;
    markLoginGrace();
    setLoginState('tap');
    if (window.__vnReelToast) window.__vnReelToast('Đang mở đăng nhập…');
    var fromPath = location.pathname;
    var p = invokeOpenLogin();
    if (p && p.catch) p.catch(function () { /* thẻ a vẫn tự đi */ });
    // Thẻ a + invoke đều không đưa đi sau 1,2s thì assign thẳng.
    setTimeout(function () {
      if (location.pathname === fromPath && !isAuthPath()) {
        setLoginState(loginState + ' → assign');
        location.assign(LOGIN_URL);
      }
    }, 1200);
  }
  // Nút đăng nhập của Facebook bị intercept (deep-link/JS chết):
  // invoke trước, vắng/lỗi thì window.open _self, cuối cùng assign.
  function openLogin() {
    var now = Date.now();
    if (now - loginNavAt < 1500) return; // chống bấm đúp
    loginNavAt = now;
    markLoginGrace();
    setLoginState('tap');
    if (window.__vnReelToast) window.__vnReelToast('Đang mở đăng nhập…');
    var fromPath = location.pathname;
    function fallback() {
      if (location.pathname !== fromPath || isAuthPath()) return;
      setLoginState(loginState + ' → window.open');
      var opened = null;
      try { opened = window.open(LOGIN_URL, '_self'); } catch (e) { /* assign dưới */ }
      setTimeout(function () {
        if (location.pathname === fromPath && !isAuthPath()) {
          setLoginState(loginState + ' → assign');
          location.assign(LOGIN_URL);
        }
      }, 900);
      return opened;
    }
    var p = invokeOpenLogin();
    if (!p) { fallback(); return; }
    p.then(function () {
      setTimeout(fallback, 900);
    }, function () { fallback(); });
  }
  // Mobile mặc định BẬT ẩn caption + nút tương tác cho sạch (bố dặn
  // 17/12): Rust gửi null khi chưa từng chọn, chỉ tắt khi đã lưu false.
  function mobileHideCaption() { return settings.mobileHideCaption !== false; }
  function mobileHideActions() { return settings.mobileHideActions !== false; }

  // CSS CHỈ DESKTOP: giấu thanh trên/cột trái, giãn khung video 100vh.
  var DESKTOP_CSS = [
    // Thanh điều hướng trên cùng + cột điều hướng/bạn bè của Facebook.
    // KHÔNG giấu [role="complementary"] bằng CSS nữa vì panel bình luận
    // cũng mang role này — phần đó xử lý bằng JS bên dưới để bình luận
    // vẫn mở xem được.
    '[role="banner"] { display: none !important; }',
    '[role="navigation"] { display: none !important; }',
    // Cột trái trang Reels (Reels/Dành cho bạn/Đang theo dõi/Trang cá
    // nhân): JS cleanupColumns() nhận diện theo nhãn rồi đánh dấu,
    // CSS giữ ẩn kể cả Facebook gắn lại inline style; tick() quét lại
    // liên tục nên render lại cũng bị ẩn, kể cả fullscreen F11.
    '[data-vnreel-leftnav="1"] { display: none !important; visibility: hidden !important; }',
    // Bỏ khoảng đệm dành cho thanh trên, cho video chiếm hết cửa sổ.
    // Video giữ đúng tỷ lệ gốc mọi khổ (vuông/ngang/dọc) bằng
    // object-fit: contain, phần thừa là nền đen căn giữa. Khung chứa
    // của Facebook có giới hạn max-width/max-height cố định: cửa sổ dọc
    // co hẹp thì video lọt nhỏ tí giữa màn hình (bố test 17/12) — nên
    // bỏ mọi giới hạn ở đây và JS (stretchVideoFrames) giãn toàn bộ
    // khung chứa tổ tiên của video theo cửa sổ. KHÔNG ép width/height
    // cố định lên thẻ video kẻo video vuông bị co méo (bố test 0.2.1):
    // video lấp đầy khung chứa đã giãn, contain giữ tỷ lệ gốc.
    'html, body { background: #000 !important; height: 100% !important; }',
    'body { padding-top: 0 !important; margin-top: 0 !important; }',
    '[role="main"] { margin: 0 !important; padding: 0 !important; width: 100vw !important; height: 100vh !important; max-width: none !important; max-height: none !important; background: #000 !important; }',
    'video { object-fit: contain !important; background: #000 !important; ' +
      'width: 100% !important; height: 100% !important; ' +
      'min-width: 0 !important; min-height: 0 !important; ' +
      'max-width: none !important; max-height: none !important; }',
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
    '[aria-label*="tiếng" i], [aria-label*="mute" i], [aria-label*="unmute" i], [aria-label*="sound" i] { pointer-events: auto !important; }'
  ];

  // CSS CHỈ MOBILE: không đụng layout feed/video của Facebook, chỉ ẩn
  // chrome thừa do JS đánh dấu (banner Mở ứng dụng/header/thanh điều
  // hướng dưới) và nâng nút của app lên trên thanh điều hướng dưới +
  // vùng an toàn, tránh chồng chéo kể cả khi chưa ẩn được thanh đó.
  var MOBILE_CSS = [
    '[data-vnreel-mobile-chrome="1"] { display: none !important; }',
    // Chừa thanh trạng thái/điều hướng Android: app edge-to-edge nên
    // video tràn đè giờ/pin/sóng (bố báo 17/12). Biến inset do
    // ensureSafeArea() đo env(safe-area-inset-*) rồi ghi vào :root;
    // dải đen cố định trên/dưới đúng chiều cao inset che phần video
    // dưới thanh hệ thống mà không xô lệch layout/snap của feed.
    // pointer-events:none nên không chặn chạm; nút app nằm trên dải.
    ':root { --vnreel-safe-top: env(safe-area-inset-top, 0px); --vnreel-safe-bottom: env(safe-area-inset-bottom, 0px); }',
    '#vn-reel-safe-top { position:fixed !important; top:0 !important; left:0 !important; right:0 !important; height:var(--vnreel-safe-top, 0px) !important; background:#000 !important; z-index:2147482000 !important; pointer-events:none !important; }',
    '#vn-reel-safe-bottom { position:fixed !important; bottom:0 !important; left:0 !important; right:0 !important; height:var(--vnreel-safe-bottom, 0px) !important; background:#000 !important; z-index:2147482000 !important; pointer-events:none !important; }',
    // Ẩn caption/tác giả + cột tương tác trên mobile (JS đánh dấu
    // data-vnreel-desc/actions; tắt tùy chọn là gỡ class, hiện lại).
    'html.vnreel-mobile.vnreel-hide-desc [data-vnreel-desc="1"] { display: none !important; }',
    'html.vnreel-mobile.vnreel-hide-actions [data-vnreel-actions="1"] { display: none !important; }',
    // Header touch phủ đầu video bị ẩn (JS đánh dấu) thì ép feed cao
    // đúng 100dvh, bỏ đệm trên, tránh khoảng đen đầu trang/lệch snap
    // từng reel. Chỉ ép khung ngoài, không đụng thẻ video/feed item.
    'html.vnreel-mobile, html.vnreel-mobile body { height: 100dvh !important; margin: 0 !important; padding: 0 !important; background: #000 !important; }',
    'html.vnreel-mobile [role="main"] { height: 100dvh !important; max-height: 100dvh !important; margin: 0 !important; padding: 0 !important; background: #000 !important; }',
    '[role="dialog"] { z-index: 2147483000 !important; }',
    // Pill loa "Nhấn để bật tiếng" góc trên trái dưới header: giữ nguyên,
    // luôn bấm được, không lớp phủ nào của app chặn.
    '[aria-label*="tiếng" i], [aria-label*="mute" i], [aria-label*="unmute" i], [aria-label*="sound" i] { pointer-events: auto !important; }',
    // Route reel touch KHÔNG có thanh điều hướng dưới (khảo sát thật)
    // nên nút app chỉ cần tránh vùng an toàn, không nâng thừa 76px.
    '#vn-reel-tools { bottom: calc(var(--vnreel-safe-bottom, 0px) + 40px) !important; }',
    '#vn-reel-donate { bottom: calc(var(--vnreel-safe-bottom, 0px) + 40px) !important; }',
    // Header đã ẩn: nút tải lên sát góc trên phải, không che pill loa
    // ở góc trên TRÁI của giao diện touch.
    '.fbmd-download-btn { top: calc(var(--vnreel-safe-top, 0px) + 14px) !important; }',
    // Chưa đăng nhập: nút Đăng nhập riêng của app cố định góc trên
    // phải, luôn bấm được; nút tải hạ xuống dưới để không che nhau
    // (ảnh máy thật 17/12: nút tải che chữ Đăng nhập của Facebook).
    '#vn-reel-login { position:fixed !important; top:calc(var(--vnreel-safe-top, 0px) + 12px) !important; right:12px !important; z-index:2147483647 !important; min-height:42px !important; padding:10px 18px !important; border:0 !important; border-radius:999px !important; background:#0866ff !important; color:#fff !important; font:600 15px system-ui,sans-serif !important; text-decoration:none !important; box-shadow:0 3px 12px rgba(0,0,0,.45) !important; pointer-events:auto !important; touch-action:manipulation !important; cursor:pointer !important; }',
    'html.vnreel-login-visible .fbmd-download-btn { top:calc(var(--vnreel-safe-top, 0px) + 66px) !important; }',
    '#vn-reel-bookmarks { height: 100dvh !important; }',
    // Không chặn vuốt dọc: feed touch tự cuộn được thì để nó cuộn,
    // inject chỉ bổ sung vuốt chuyển video khi feed đứng yên.
    'html.vnreel-mobile body, html.vnreel-mobile [role="main"], html.vnreel-mobile video { touch-action: pan-y !important; }'
  ];

  // CSS DÙNG CHUNG hai nền tảng: nút tải, nút gộp, nút quà, panel đánh dấu.
  var COMMON_CSS = [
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
    '@keyframes fbmd-spin { to { transform:rotate(360deg); } }',
    // Thanh công cụ nổi: MỘT nút tròn đỏ duy nhất góc dưới phải, bấm vào
    // sổ dọc các nút con kèm nhãn chữ phía trên, bấm lại/bấm ra ngoài thì
    // thu gọn (bố dặn 17/12 cho gọn, 6 nút rời chiếm chỗ). Mặc định thu
    // gọn mỗi lần mở app.
    // Hộp chứa nút gộp KHÔNG nhận chạm: menu ẩn (visibility:hidden)
    // vẫn chiếm layout cao ~400px phía phải, hộp nhận chạm là chắn
    // mất nút Facebook nằm dưới (tường đăng nhập 17/12). Chỉ nút
    // chính + nút con mới nhận chạm.
    '#vn-reel-tools { position:fixed !important; right:14px !important; bottom:40px !important; z-index:2147483647 !important; display:flex !important; flex-direction:column !important; align-items:flex-end !important; gap:10px !important; opacity:.45 !important; transition:opacity .2s ease !important; font-family:system-ui,sans-serif !important; pointer-events:none !important; }',
    '#vn-reel-tools-main, .vnreel-tool-btn { pointer-events:auto !important; }',
    '#vn-reel-tools:hover, #vn-reel-tools.vnreel-open { opacity:1 !important; }',
    '#vn-reel-tools-menu { display:flex !important; flex-direction:column !important; align-items:flex-end !important; gap:8px !important; opacity:0 !important; visibility:hidden !important; transform:translateY(12px) scale(.96) !important; transform-origin:bottom right !important; pointer-events:none !important; transition:opacity .18s ease, transform .18s ease, visibility .18s !important; }',
    '#vn-reel-tools.vnreel-open #vn-reel-tools-menu { opacity:1 !important; visibility:visible !important; transform:translateY(0) scale(1) !important; pointer-events:auto !important; }',
    '.vnreel-tool-btn { display:flex !important; align-items:center !important; gap:8px !important; height:42px !important; padding:0 14px 0 10px !important; margin:0 !important; border:0 !important; border-radius:999px !important; background:rgba(220,38,38,.94) !important; color:#fff !important; cursor:pointer !important; box-shadow:0 2px 8px rgba(0,0,0,.45) !important; transition:transform .15s ease, background .15s ease !important; }',
    '.vnreel-tool-btn:hover { background:rgba(185,28,28,.97) !important; transform:translateX(-2px) !important; }',
    '.vnreel-tool-btn:active { transform:scale(.96) !important; }',
    '.vnreel-tool-icon { font-size:19px !important; line-height:1 !important; min-width:24px !important; text-align:center !important; pointer-events:none !important; }',
    '.vnreel-tool-label { font-size:13px !important; font-weight:600 !important; line-height:1 !important; white-space:nowrap !important; pointer-events:none !important; }',
    '#vn-reel-tools-main { width:52px !important; height:52px !important; padding:0 !important; margin:0 !important; border:0 !important; border-radius:50% !important; background:rgba(220,38,38,.95) !important; color:#fff !important; font-size:26px !important; line-height:1 !important; cursor:pointer !important; box-shadow:0 3px 12px rgba(0,0,0,.5) !important; transition:transform .18s ease, background .15s ease !important; }',
    '#vn-reel-tools-main:hover { background:rgba(185,28,28,.98) !important; }',
    '#vn-reel-tools.vnreel-open #vn-reel-tools-main { transform:rotate(90deg) !important; }',
    // Nút mời cafe hình hộp quà 🎁 góc dưới trái, bắt mắt vừa phải
    // (bố dặn 17/12): nền đỏ thương hiệu, chấm vàng nhỏ, lắc nhẹ
    // vài giây một lần, không che video. Bật/tắt ở menu Xem →
    // Hiện nút mời cafe, mặc định hiện.
    '@keyframes vnreel-gift-wiggle { 0%, 82%, 100% { transform:rotate(0deg); } 85% { transform:rotate(-9deg); } 88% { transform:rotate(8deg); } 91% { transform:rotate(-6deg); } 94% { transform:rotate(4deg); } 97% { transform:rotate(0deg); } }',
    '#vn-reel-donate { position:fixed !important; left:14px !important; bottom:40px !important; z-index:2147483647 !important; width:44px !important; height:44px !important; padding:0 !important; margin:0 !important; border:2px solid rgba(255,255,255,.85) !important; border-radius:50% !important; background:linear-gradient(145deg, rgba(239,68,68,.96), rgba(185,28,28,.96)) !important; color:#fff !important; font-size:21px !important; line-height:1 !important; cursor:pointer !important; opacity:.94 !important; box-shadow:0 3px 12px rgba(220,38,38,.55), 0 2px 8px rgba(0,0,0,.45) !important; transition:opacity .2s ease, transform .15s ease !important; font-family:system-ui,sans-serif !important; animation:vnreel-gift-wiggle 4.5s ease-in-out infinite !important; }',
    '#vn-reel-donate::after { content:"" !important; position:absolute !important; top:-1px !important; right:-1px !important; width:11px !important; height:11px !important; border-radius:50% !important; background:#facc15 !important; border:2px solid #fff !important; box-shadow:0 1px 4px rgba(0,0,0,.4) !important; pointer-events:none !important; }',
    '#vn-reel-donate:hover { opacity:1 !important; transform:scale(1.12) !important; animation:none !important; }',
    '#vn-reel-donate:active { transform:scale(.94) !important; animation:none !important; }',
    'html.vnreel-hide-donate #vn-reel-donate { display:none !important; }',
    // Panel Video đã đánh dấu: cột phải trên nền tối, đóng được, không
    // phá khung video (video vẫn phát phía sau).
    '#vn-reel-bookmarks { position:fixed !important; top:0 !important; right:0 !important; z-index:2147483646 !important; width:min(380px,92vw) !important; height:100vh !important; display:flex !important; flex-direction:column !important; background:rgba(24,25,26,.97) !important; color:#e4e6eb !important; font-family:system-ui,sans-serif !important; box-shadow:-4px 0 18px rgba(0,0,0,.55) !important; }',
    '#vn-reel-bookmarks .vnreel-bm-head { display:flex !important; align-items:center !important; justify-content:space-between !important; padding:14px 16px !important; border-bottom:1px solid rgba(255,255,255,.12) !important; }',
    '#vn-reel-bookmarks .vnreel-bm-title { font-size:16px !important; font-weight:700 !important; }',
    '#vn-reel-bookmarks .vnreel-bm-close { width:34px !important; height:34px !important; border:0 !important; border-radius:50% !important; background:rgba(255,255,255,.1) !important; color:#fff !important; font-size:16px !important; cursor:pointer !important; }',
    '#vn-reel-bookmarks .vnreel-bm-list { flex:1 !important; overflow-y:auto !important; padding:8px !important; }',
    '#vn-reel-bookmarks .vnreel-bm-item { display:flex !important; align-items:stretch !important; gap:6px !important; margin:0 0 6px !important; }',
    '#vn-reel-bookmarks .vnreel-bm-open { flex:1 !important; text-align:left !important; border:0 !important; border-radius:10px !important; background:rgba(255,255,255,.06) !important; color:#e4e6eb !important; padding:10px 12px !important; cursor:pointer !important; font-family:inherit !important; }',
    '#vn-reel-bookmarks .vnreel-bm-open:hover { background:rgba(220,38,38,.28) !important; }',
    '#vn-reel-bookmarks .vnreel-bm-name { display:block !important; font-size:14px !important; font-weight:600 !important; line-height:1.35 !important; word-break:break-word !important; }',
    '#vn-reel-bookmarks .vnreel-bm-date { display:block !important; margin-top:3px !important; font-size:12px !important; color:#b0b3b8 !important; }',
    '#vn-reel-bookmarks .vnreel-bm-del { width:38px !important; border:0 !important; border-radius:10px !important; background:rgba(255,255,255,.06) !important; color:#f87171 !important; font-size:15px !important; cursor:pointer !important; }',
    '#vn-reel-bookmarks .vnreel-bm-del:hover { background:rgba(220,38,38,.4) !important; color:#fff !important; }',
    '#vn-reel-bookmarks .vnreel-bm-empty { padding:22px 16px !important; font-size:14px !important; line-height:1.5 !important; color:#b0b3b8 !important; }',
    '#vn-reel-bookmarks .vnreel-bm-foot { padding:12px 16px !important; border-top:1px solid rgba(255,255,255,.12) !important; }',
    '#vn-reel-bookmarks .vnreel-bm-clear { width:100% !important; height:40px !important; border:0 !important; border-radius:10px !important; background:rgba(220,38,38,.85) !important; color:#fff !important; font-size:14px !important; font-weight:600 !important; cursor:pointer !important; font-family:inherit !important; }'
  ];

  // CSS nền tảng đặt SAU CSS dùng chung để ghi đè vị trí nút trên mobile.
  var CSS = COMMON_CSS.concat(IS_MOBILE ? MOBILE_CSS : DESKTOP_CSS).join('\n');

  function ensureStyle() {
    // Trang auth/xác thực: gỡ cả CSS của app (nền đen/100dvh mobile
    // ép layout trang login/captcha) — để Facebook tự hiển thị sạch.
    if (IS_MOBILE && isAuthPath()) {
      var old = document.getElementById('vn-reel-style');
      if (old) old.remove();
      removeAppOverlaysForAuth();
      return;
    }
    if (!document.getElementById('vn-reel-style')) {
      var s = document.createElement('style');
      s.id = 'vn-reel-style';
      s.textContent = CSS;
      (document.head || document.documentElement).appendChild(s);
    }
    if (IS_MOBILE && !loginWallActive && !isAuthPath()) ensureSafeArea();
  }

  // Đo inset thanh hệ thống: cần viewport-fit=cover thì WebView mới
  // báo env(safe-area-inset-*) thật; trang Facebook có thể ghi đè meta
  // viewport nên kiểm lại mỗi lượt (rẻ). Env vẫn 0 (WebView không báo)
  // mà app đang edge-to-edge thì dự phòng 28px cho thanh trạng thái —
  // thà thừa một dải đen mỏng còn hơn video đè giờ/pin/sóng.
  var lastSafeAreaAt = 0;
  function ensureSafeArea() {
    try {
      var meta = document.querySelector('meta[name="viewport"]');
      if (meta) {
        var content = meta.getAttribute('content') || '';
        if (!/viewport-fit\s*=\s*cover/i.test(content)) {
          meta.setAttribute('content',
            content.replace(/,?\s*viewport-fit\s*=[^,]*/i, '') + ', viewport-fit=cover');
        }
      }
    } catch (e) { /* bỏ qua, còn dự phòng 28px */ }
    if (!document.body) return;
    ['vn-reel-safe-top', 'vn-reel-safe-bottom'].forEach(function (id) {
      if (!document.getElementById(id)) {
        var strip = document.createElement('div');
        strip.id = id;
        strip.setAttribute('aria-hidden', 'true');
        document.body.appendChild(strip);
      }
    });
    var now = Date.now();
    if (now - lastSafeAreaAt < 2000) return;
    lastSafeAreaAt = now;
    try {
      var probe = document.createElement('div');
      probe.style.cssText = 'position:fixed;top:0;left:0;width:0;visibility:hidden;' +
        'padding-top:env(safe-area-inset-top, 0px);' +
        'padding-bottom:env(safe-area-inset-bottom, 0px);';
      document.body.appendChild(probe);
      var cs = getComputedStyle(probe);
      var top = parseFloat(cs.paddingTop) || 0;
      var bottom = parseFloat(cs.paddingBottom) || 0;
      probe.remove();
      var root = document.documentElement.style;
      root.setProperty('--vnreel-safe-top', (top > 0 ? top : 28) + 'px');
      root.setProperty('--vnreel-safe-bottom', bottom + 'px');
    } catch (e) { /* giữ env() trong CSS */ }
  }

  window.__vnReelApplySettings = function (next) {
    if (next) settings = next;
    // Mobile: mặc định BẬT ẩn caption/tương tác (chỉ tắt khi đã lưu
    // false); desktop giữ lựa chọn menu Xem như cũ.
    document.documentElement.classList.toggle('vnreel-hide-desc',
      IS_MOBILE ? mobileHideCaption() : !!settings.hideDescription);
    document.documentElement.classList.toggle('vnreel-hide-actions',
      IS_MOBILE ? mobileHideActions() : !!settings.hideActions);
    // Mặc định hiện nút mời cafe; chỉ giấu khi người dùng tắt hẳn.
    document.documentElement.classList.toggle('vnreel-hide-donate', settings.showDonate === false);
    if (IS_MOBILE) {
      markMobileOverlays();
      updateMobileToggleButtons();
      return; // mobile: không ép tốc độ/layout desktop
    }
    if (settings.hideDescription) markDescriptions();
    if (settings.hideActions) markActions();
    applyPlaybackRate();
  };

  window.__vnReelToast = function (msg) {
    if (IS_MOBILE && isAuthPath()) return;
    var t = document.getElementById('vn-reel-toast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'vn-reel-toast';
      t.style.cssText = 'position:fixed;left:50%;bottom:104px;transform:translateX(-50%);' +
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
    return p.startsWith('/reel') || p.startsWith('/login') ||
      p.startsWith('/checkpoint') || p.startsWith('/two_step_verification') ||
      p.startsWith('/two-factor') || p.startsWith('/twofactor') ||
      p.startsWith('/recover') || p.startsWith('/reg') ||
      p.startsWith('/security') || p.startsWith('/identity') ||
      p.startsWith('/confirmemail') || p.startsWith('/confirm') ||
      p.startsWith('/auth') || p.startsWith('/oauth') ||
      p.startsWith('/dialog/oauth') ||
      p.startsWith('/unified/') || p.startsWith('/captcha') ||
      p.startsWith('/challenge');
  }
  // Đường trang chủ/feed/profile đã biết: đăng nhập xong Facebook hay
  // đáp về '/' và lịch sử back còn nguyên trang chủ — các đường này
  // KHÔNG được ân hạn auth, thấy là kéo về Reels ngay (login6: login
  // xong vuốt back nhảy trang chủ rồi ở luôn vì '/' từng nằm trong
  // whitelist). Profile dạng /<username> không liệt kê hết được nên
  // dựa thêm vào việc xóa ân hạn khi đã đáp Reels (dưới) + tick quét.
  function isKnownNonReelPath(p) {
    return p === '/' || p === '/home.php' || p === '/profile.php' ||
      p.startsWith('/watch') || p.startsWith('/groups') ||
      p.startsWith('/friends') || p.startsWith('/marketplace') ||
      p.startsWith('/notifications') || p.startsWith('/messages') ||
      p.startsWith('/bookmarks') || p.startsWith('/pages') ||
      p.startsWith('/events') || p.startsWith('/gaming') ||
      p === '/me' || p.startsWith('/me/');
  }
  function clearLoginGrace() {
    try {
      sessionStorage.removeItem('vnreel-login-at');
      sessionStorage.removeItem('vnreel-login-auth-seen');
    } catch (e) {}
  }
  var bouncing = false;
  function guardPath() {
    var p = location.pathname;
    if (isAuthPath()) {
      // Đã vào luồng auth thật: ghi dấu để khi đáp Reels thì xóa ân
      // hạn, từ đó guard siết chặt ngay, back không lọt trang chủ.
      if (loginGraceActive()) {
        try { sessionStorage.setItem('vnreel-login-auth-seen', '1'); } catch (e) {}
      }
      return;
    }
    if (p.startsWith('/reel')) {
      var authSeen = false;
      try { authSeen = sessionStorage.getItem('vnreel-login-auth-seen') === '1'; } catch (e) {}
      if (authSeen) clearLoginGrace();
      return;
    }
    if (bouncing) return;
    // Ân hạn auth chỉ cho qua đường trung gian lạ của chuỗi chuyển
    // hướng đăng nhập; trang chủ/feed/profile đã biết thì kéo về
    // Reels bất kể ân hạn.
    if (loginGraceActive() && !isKnownNonReelPath(p)) return;
    bouncing = true;
    location.replace(REELS_HOME);
  }
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    var u;
    try { u = new URL(a.href, location.href); } catch (err) { return; }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return;
    var host = u.hostname;
    if (host !== 'facebook.com' && !host.endsWith('.facebook.com')) return;
    if (pathAllowed(u.pathname) || (loginGraceActive() && isAuthPath())) return;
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
  // Back hệ thống/vuốt cạnh Android đi theo lịch sử WebView: sau
  // đăng nhập lịch sử còn trang chủ/login nên back là nhảy về đó.
  // Mobile ở Reels thì gài một sentinel cùng URL: back chạm sentinel
  // (popstate) thay vì rời Reels, ta gài lại và ở yên. Back từ trang
  // lạ (trang chủ/feed/profile) do guardPath kéo về Reels.
  var backSentinelArmed = false;
  function armBackSentinel() {
    if (!IS_MOBILE || backSentinelArmed) return;
    if (!location.pathname.startsWith('/reel')) return;
    backSentinelArmed = true;
    try { history.pushState({ vnReelSentinel: true }, '', location.href); } catch (e) {}
  }
  window.addEventListener('popstate', function () {
    backSentinelArmed = false;
    if (IS_MOBILE && location.pathname.startsWith('/reel')) {
      var panel = document.getElementById('vn-reel-bookmarks');
      if (panel) { closeBookmarks(); armBackSentinel(); return; }
      armBackSentinel();
      return;
    }
    setTimeout(guardPath, 0);
  });

  function goBack() {
    // Mobile đang ở Reels: ở yên, không history.back() về trang
    // chủ/login trong lịch sử sau đăng nhập.
    if (IS_MOBILE && location.pathname.startsWith('/reel')) return;
    if (history.length > 1) { history.back(); setTimeout(guardPath, 300); }
    else location.href = REELS_HOME;
  }
  // Về Reels = RESET sạch cửa sổ (bố dặn 17/12): điều hướng SPA thường
  // không dọn trạng thái lạ của giao diện. Query mốc thời gian ép webview
  // tải document mới hoàn toàn về /reel/ (kể cả đang ở /reel/ hay trang
  // bình luận/profile), inject/CSS áp lại từ đầu. Không đụng cookie nên
  // giữ đăng nhập; settings nằm phía Rust, tiêm lại qua initialization
  // script nên tốc độ/ẩn mô tả/thư mục lưu... giữ nguyên.
  var resettingHome = false;
  function goHome() {
    if (resettingHome) return;
    resettingHome = true;
    if (window.__vnReelToast) window.__vnReelToast('Đang làm mới Reels…');
    setTimeout(function () {
      location.replace(REELS_HOME + '?vn_reel_reset=' + Date.now());
    }, 350);
  }
  window.__vnReelGoHome = goHome;

  // Vừa reset xong: gỡ query mốc thời gian khỏi URL cho sạch và báo toast.
  function finishHomeReset() {
    try {
      var u = new URL(location.href);
      if (!u.searchParams.has('vn_reel_reset')) return;
      u.searchParams.delete('vn_reel_reset');
      history.replaceState(null, '', u.pathname + u.search + u.hash);
    } catch (e) { return; }
    if (window.__vnReelToast) window.__vnReelToast('Đã làm mới Reels');
  }

  function currentVideo() {
    var vids = Array.prototype.slice.call(document.querySelectorAll('video'));
    if (!vids.length) return null;
    var best = null, bestScore = -1;
    var centerBest = null, centerScore = -1;
    vids.forEach(function (v) {
      var r = v.getBoundingClientRect();
      var visible = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
      var score = visible * r.width;
      if (score > bestScore) { bestScore = score; best = v; }
      // Mobile feed vuốt dọc: video phủ tâm màn hình mới là video đang
      // xem, tránh chọn nhầm video kế lúc đang vuốt dở.
      if (r.top <= innerHeight / 2 && r.bottom >= innerHeight / 2 &&
          score > centerScore) { centerScore = score; centerBest = v; }
    });
    return (IS_MOBILE && centerBest) ? centerBest : best;
  }

  var vnReelDiag = { loginSheetHidden: 0, videosTrimmed: 0, videosRestored: 0 };
  window.__vnReelDiag = vnReelDiag;
  function diagLog(msg) {
    try { console.info('[VN Reel] ' + msg); } catch (e) { /* bỏ qua */ }
  }
  function isAuthPath() {
    var p = location.pathname;
    return p.startsWith('/login') || p.startsWith('/checkpoint') ||
      p.startsWith('/two_step_verification') || p.startsWith('/two-factor') ||
      p.startsWith('/twofactor') || p.startsWith('/recover') ||
      p.startsWith('/reg') || p.startsWith('/security') ||
      p.startsWith('/identity') || p.startsWith('/confirmemail') ||
      p.startsWith('/confirm') || p.startsWith('/auth') ||
      p.startsWith('/oauth') || p.startsWith('/dialog/oauth') ||
      p.startsWith('/unified/') || p.startsWith('/captcha') ||
      p.startsWith('/challenge');
  }
  function removeAppOverlaysForAuth() {
    document.documentElement.classList.remove('vnreel-login-visible');
    ['vn-reel-login', 'vn-reel-tools', 'vn-reel-donate', 'vn-reel-bookmarks',
     'vn-reel-safe-top', 'vn-reel-safe-bottom', 'vn-reel-toast', 'vn-reel-stamp'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.remove();
    });
    document.querySelectorAll('.fbmd-download-btn').forEach(function (b) { b.remove(); });
  }
  // Tường đăng nhập touch ("Còn nhiều nội dung khác đáng xem / Mở ứng
  // dụng / Đăng nhập vào Facebook", ảnh máy thật 17/12): các nút của
  // Facebook trên tường bấm không ăn trong WebView (deep-link/JS của
  // Facebook), nút Đăng nhập của app cũng chết theo. Nhận diện theo
  // nút "Đăng nhập vào Facebook" hoặc cụm chữ tường; khi ở tường:
  // gỡ mọi lớp phủ của app (trừ nút Đăng nhập riêng), ẩn nút Mở ứng
  // dụng, và click đăng nhập được intercept điều hướng thẳng
  // LOGIN_URL (listener capture bên dưới). Đồng thời tick/maintenance
  // ngừng quét DOM nặng khi ở tường để main thread không nghẽn chạm.
  function loginWallButtons() {
    var found = { wall: false, openApp: [] };
    if (!document.body) return found;
    document.querySelectorAll('a, button, [role="button"]').forEach(function (el) {
      if (el.id === 'vn-reel-login') return;
      if (el.closest('#vn-reel-tools, #vn-reel-donate, #vn-reel-bookmarks')) return;
      var text = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (/^(đăng nhập vào facebook|log in to facebook|sign in to facebook)$/i.test(text)) {
        found.wall = true;
      }
      if (/^(mở ứng dụng|open app|use app|get app)$/i.test(text)) {
        found.openApp.push(el);
      }
    });
    if (!found.wall && document.body) {
      var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      var node, scanned = 0;
      while ((node = walker.nextNode()) && scanned++ < 400) {
        if (/còn nhiều nội dung khác đáng xem|hãy đăng nhập để khám phá|there'?s more to see|log in to (explore|see more)/i
            .test(node.nodeValue || '')) { found.wall = true; break; }
      }
    }
    return found;
  }
  var loginWallActive = false;
  function handleLoginWall() {
    if (!IS_MOBILE || isAuthPath()) { loginWallActive = false; return false; }
    var found = loginWallButtons();
    loginWallActive = found.wall;
    if (!found.wall) return false;
    // Gỡ mọi lớp phủ chắn chạm, chỉ giữ nút Đăng nhập của app.
    // KHÔNG gỡ toast/stamp chẩn đoán: toast pointer-events:none, gỡ
    // mỗi tick là bố bấm Đăng nhập không thấy phản hồi gì.
    ['vn-reel-tools', 'vn-reel-donate', 'vn-reel-bookmarks',
     'vn-reel-safe-top', 'vn-reel-safe-bottom'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.remove();
    });
    document.querySelectorAll('.fbmd-download-btn').forEach(function (b) { b.remove(); });
    found.openApp.forEach(function (el) {
      el.setAttribute('data-vnreel-mobile-chrome', '1');
      el.style.setProperty('display', 'none', 'important');
    });
    ensureAppLoginButton();
    return true;
  }
  function ensureAppLoginButton() {
    if (!document.body) return null;
    document.documentElement.classList.add('vnreel-login-visible');
    var btn = document.getElementById('vn-reel-login');
    if (!btn) {
      btn = document.createElement('a');
      btn.id = 'vn-reel-login';
      btn.textContent = 'Đăng nhập';
      btn.setAttribute('aria-label', 'Đăng nhập Facebook');
      document.body.appendChild(btn);
    }
    // Thẻ <a> THẬT: href thẳng trang login, target _self, KHÔNG
    // preventDefault — WebView điều hướng tự nhiên. onclick chỉ ghi
    // trạng thái + thử invoke song song, không chặn link.
    btn.href = LOGIN_URL;
    btn.target = '_self';
    btn.rel = 'noopener';
    btn.onclick = function (e) { e.stopPropagation(); onAppLoginTap(); };
    return btn;
  }
  // Intercept mọi nút đăng nhập của Facebook khi chưa ở trang auth:
  // nút trên tường/header có thể là deep-link/JS chết trong WebView,
  // tự điều hướng thẳng trang login touch cho chắc. Không đụng nút
  // submit trong form đăng nhập (isAuthPath) hay nút của app.
  document.addEventListener('click', function (e) {
    if (!IS_MOBILE || isAuthPath()) return;
    var el = e.target && e.target.closest
      ? e.target.closest('a, button, [role="button"]') : null;
    if (!el || el.id === 'vn-reel-login') return;
    if (el.closest('#vn-reel-tools, #vn-reel-donate, #vn-reel-bookmarks')) return;
    var text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    var label = (el.getAttribute('aria-label') || '').trim();
    if (/^(đăng nhập|đăng nhập vào facebook|log in|log in to facebook|sign in|sign in to facebook)$/i.test(text) ||
        /^(đăng nhập|log in|sign in)$/i.test(label)) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      openLogin();
    }
  }, true);
  function visibleRect(el) {
    var r = el.getBoundingClientRect();
    return (r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight) ? r : null;
  }
  function loginHrefFrom(el) {
    var a = el && el.closest ? el.closest('a[href]') : null;
    if (a) {
      try {
        var u = new URL(a.href, location.href);
        if ((u.hostname === 'facebook.com' || u.hostname.endsWith('.facebook.com')) &&
            u.pathname.startsWith('/login')) return u.href;
      } catch (e) { /* dùng mặc định dưới */ }
    }
    return LOGIN_URL;
  }
  // Sheet đáy "Tận hưởng trải nghiệm trọn vẹn / Mở ứng dụng / Đăng
  // nhập" chắn nửa màn hình khi chưa đăng nhập (ảnh máy thật 17/12):
  // nhận diện theo text, leo ancestor chọn sheet rộng gần hết màn,
  // sát đáy, chứa Mở ứng dụng, không chứa video. Ẩn sheet nhưng vẫn
  // giữ đường đăng nhập bằng nút riêng cố định góc trên phải.
  function hideLoginUpsellSheet() {
    if (!document.body || !document.createTreeWalker) return null;
    var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    var seeds = [];
    var node;
    while ((node = walker.nextNode()) && seeds.length < 8) {
      var t = (node.nodeValue || '').replace(/\s+/g, ' ').trim();
      if (/tận hưởng trải nghiệm trọn vẹn|enjoy the full experience/i.test(t)) {
        if (node.parentElement) seeds.push(node.parentElement);
      }
    }
    // Dự phòng: nút Mở ứng dụng ở nửa dưới màn hình.
    document.querySelectorAll('a, button, [role="button"]').forEach(function (el) {
      if (el.id === 'vn-reel-login') return;
      var text = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (!/^(mở ứng dụng|open app|use app|get app)$/i.test(text)) return;
      var r = visibleRect(el);
      if (r && r.top > innerHeight * 0.45) seeds.push(el);
    });
    var best = null;
    var loginHref = null;
    seeds.forEach(function (seed) {
      var el = seed;
      for (var up = 0; up < 10 && el && el !== document.body; up++) {
        if (el.querySelector && el.querySelector('video')) break;
        var r = el.getBoundingClientRect();
        var text = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (r.width >= innerWidth * 0.88 && r.bottom >= innerHeight - 24 &&
            r.height >= 150 && r.height <= innerHeight * 0.72 &&
            /mở ứng dụng|open app|use app|get app/i.test(text)) {
          best = el; // khối cao nhất còn thỏa, vẫn không chứa video
          var login = el.querySelector('a[href*="/login"], button, [role="button"]');
          if (login && /đăng nhập|log in|sign in/i.test(login.textContent || '')) {
            loginHref = loginHrefFrom(login);
          }
        }
        el = el.parentElement;
      }
    });
    if (best && best.getAttribute('data-vnreel-mobile-chrome') !== '1') {
      best.setAttribute('data-vnreel-mobile-chrome', '1');
      best.style.setProperty('display', 'none', 'important');
      vnReelDiag.loginSheetHidden++;
      diagLog('đã ẩn sheet mời mở ứng dụng');
    }
    return best ? (loginHref || LOGIN_URL) : null;
  }
  function ensureMobileLoginButton() {
    if (!IS_MOBILE || isAuthPath()) return;
    var sheetHref = hideLoginUpsellSheet();
    var topLogin = null;
    document.querySelectorAll('a, button, [role="button"]').forEach(function (el) {
      if (topLogin || el.id === 'vn-reel-login') return;
      if (el.closest('#vn-reel-tools, #vn-reel-donate, #vn-reel-bookmarks')) return;
      if (el.closest('[data-vnreel-mobile-chrome="1"]')) return;
      var text = (el.textContent || '').replace(/\s+/g, ' ').trim();
      var label = (el.getAttribute('aria-label') || '').trim();
      if (!/^(đăng nhập|log in|sign in)$/i.test(text) &&
          !/^(đăng nhập|log in|sign in)$/i.test(label)) return;
      var r = visibleRect(el);
      if (r && r.top < 160) topLogin = el;
    });
    if (!sheetHref && !topLogin) {
      document.documentElement.classList.remove('vnreel-login-visible');
      var old = document.getElementById('vn-reel-login');
      if (old) old.remove();
      return;
    }
    document.documentElement.classList.add('vnreel-login-visible');
    // Ẩn wordmark facebook góc trên trái (chỉ khối nhỏ chứa đúng chữ
    // đó, không chứa Đăng nhập/video) để khỏi chồng thanh trạng thái.
    document.querySelectorAll('a, span, div, [aria-label]').forEach(function (el) {
      if (el.closest('#vn-reel-tools, #vn-reel-donate, #vn-reel-login')) return;
      var text = (el.textContent || '').replace(/\s+/g, ' ').trim();
      var label = (el.getAttribute('aria-label') || '').trim();
      if (!/^facebook$/i.test(text) && !/^facebook$/i.test(label)) return;
      if (el.querySelector && el.querySelector('video, a[href*="/login"]')) return;
      var r = visibleRect(el);
      if (r && r.left < 24 && r.top < 90 && r.width <= 220 && r.height <= 64) {
        el.setAttribute('data-vnreel-mobile-chrome', '1');
        el.style.setProperty('display', 'none', 'important');
      }
    });
    // Luôn điều hướng thẳng LOGIN_URL, không dùng href lấy từ nút
    // Facebook (có thể là deep-link/JS chết trong WebView).
    ensureAppLoginButton();
  }

  // Giảm bộ nhớ Android: feed touch nạp sẵn nhiều reel, mỗi video giữ
  // decoder/buffer riêng dễ bị hệ thống giết app. Chỉ giữ video đang
  // xem ±1; video xa hơn tạm dừng, preload=none và gỡ src (lưu lại để
  // khôi phục khi vuốt tới gần). Không đụng video đang xem.
  var trimmedVideos = new WeakMap();
  var lastTrimAt = 0;
  function trimOffscreenVideos() {
    if (!IS_MOBILE || isAuthPath()) return;
    var now = Date.now();
    if (now - lastTrimAt < 1800) return;
    lastTrimAt = now;
    var vids = Array.prototype.slice.call(document.querySelectorAll('video'));
    if (vids.length <= 3) return;
    var cur = currentVideo();
    var curIdx = cur ? vids.indexOf(cur) : 0;
    vids.forEach(function (v, idx) {
      var dist = Math.abs(idx - curIdx);
      var r = v.getBoundingClientRect();
      var farAway = r.bottom < -innerHeight * 0.6 || r.top > innerHeight * 1.6;
      if (dist <= 1) {
        var saved = trimmedVideos.get(v);
        if (saved) {
          trimmedVideos.delete(v);
          try {
            if (saved.src && !v.getAttribute('src')) v.setAttribute('src', saved.src);
            v.preload = saved.preload || 'metadata';
            if (saved.src) v.load();
            vnReelDiag.videosRestored++;
          } catch (e) { /* Facebook tự nạp lại khi vuốt tới */ }
        }
        return;
      }
      try { if (!v.paused) v.pause(); } catch (e) { /* bỏ qua */ }
      if (!farAway) return;
      if (!trimmedVideos.has(v)) {
        trimmedVideos.set(v, {
          src: v.getAttribute('src') || '',
          preload: v.preload || ''
        });
      }
      try {
        v.preload = 'none';
        if (v.getAttribute('src')) {
          v.removeAttribute('src');
          v.load(); // nhả buffer/decoder của video xa
          vnReelDiag.videosTrimmed++;
        }
      } catch (e) { /* bỏ qua, đã pause là chính */ }
    });
  }

  // Gộp mọi quét DOM mobile vào một lịch duy nhất có debounce + trần
  // chờ: MutationObserver của feed bắn liên tục, quét toàn trang mỗi
  // lần là nguyên nhân giật/nóng máy. Tối đa ~1 lượt/900ms.
  var mobileMaintTimer = null;
  var mobileMaintFirstAt = 0;
  function scheduleMobileMaintenance() {
    if (!IS_MOBILE) return;
    var now = Date.now();
    if (!mobileMaintFirstAt) mobileMaintFirstAt = now;
    if (mobileMaintTimer) clearTimeout(mobileMaintTimer);
    var delay = (now - mobileMaintFirstAt > 1800) ? 0 : 700;
    mobileMaintTimer = setTimeout(function () {
      mobileMaintTimer = null;
      mobileMaintFirstAt = 0;
      ensureStyle();
      if (isAuthPath()) { removeAppOverlaysForAuth(); return; }
      // Tường đăng nhập: chỉ gỡ lớp phủ + giữ nút Đăng nhập, ngừng
      // quét DOM nặng để chạm không nghẽn main thread.
      if (handleLoginWall()) return;
      ensureButtons();
      hideMobileChrome();
      markMobileOverlays();
      scanVideos();
      trimOffscreenVideos();
    }, delay);
  }

  // Mobile: ẩn chrome thừa của Facebook mobile mà không đụng layout
  // feed — banner/nút "Mở ứng dụng", header trên (chỉ khi không chứa
  // nút Đăng nhập, kẻo khóa luôn đường đăng nhập), thanh điều hướng
  // dưới. Chỉ giấu khối fixed/sticky sát mép trên/dưới, không chứa
  // video, không chứa nút loa; selector trượt thì để nguyên, feed vẫn
  // chạy tự nhiên. tick() quét lại nên Facebook render lại cũng bị ẩn.
  var lastHideChromeAt = 0;
  function hideMobileChrome() {
    if (!IS_MOBILE) return;
    // Tiết lưu: quét DOM + getComputedStyle mỗi tick 800ms dễ giật video.
    var nowMs = Date.now();
    if (nowMs - lastHideChromeAt < 2000) return;
    lastHideChromeAt = nowMs;
    if (isAuthPath()) { removeAppOverlaysForAuth(); return; }
    ensureMobileLoginButton();
    function mark(el) {
      el.setAttribute('data-vnreel-mobile-chrome', '1');
      el.style.setProperty('display', 'none', 'important');
    }
    // Nút viên "Mở ứng dụng" đứng riêng góc trên phải: giấu đúng nút,
    // giữ nguyên phần header còn lại (nhất là Đăng nhập).
    document.querySelectorAll('a, button, [role="button"]').forEach(function (el) {
      var text = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (!/^(mở ứng dụng|open app|use app|get app)$/i.test(text)) return;
      var r = el.getBoundingClientRect();
      if (r.width && r.height && r.height <= 64 && r.top < 140) mark(el);
    });
    // Header touch thật (khảo sát 17/12): thanh đen phủ đầu video gồm
    // nút aria-label "Quay lại", tiêu đề "Reels", nút "Tìm kiếm",
    // avatar "Trang cá nhân của bạn và mục Reels" và pill text
    // "Mở ứng dụng" tích hợp trong header (không banner riêng). Nhận
    // diện theo các mỏ neo aria-label/text đó (kèm nhãn tiếng Anh dự
    // phòng), leo ancestor chọn khối rộng ~100% màn, top≈0, cao
    // ~48-56px, chứa >=2 mỏ neo, không chứa video/pill loa/cột tương
    // tác/caption (khối cao vậy không chứa nổi các phần đó). Có nút
    // Đăng nhập trong header thì giữ lại, kẻo khóa đường đăng nhập.
    // Pill loa, cột Thích/Bình luận/Chia sẻ và caption nằm ngoài header
    // nên không bị đụng. tick() + MutationObserver quét lại liên tục.
    var HEADER_ANCHORS = [
      'quay lại', 'back', 'tìm kiếm', 'search',
      'trang cá nhân của bạn và mục reels', 'your profile and reels',
      'chuyển đến trang cá nhân reels của bạn', 'go to your reels profile',
      'mở ứng dụng', 'open app', 'use app', 'get app'
    ];
    function headerAnchorCount(root) {
      var found = {};
      root.querySelectorAll('[aria-label], a, button, [role="button"]').forEach(function (n) {
        var label = (n.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().toLowerCase();
        var text = (n.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
        HEADER_ANCHORS.forEach(function (a) {
          if (label === a || text === a) found[a] = true;
        });
      });
      return Object.keys(found).length;
    }
    var anchors = [];
    document.querySelectorAll('[aria-label], a, button, [role="button"]').forEach(function (el) {
      if (el.closest('#vn-reel-tools, #vn-reel-donate, #vn-reel-bookmarks')) return;
      var label = (el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().toLowerCase();
      var text = (el.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
      if (HEADER_ANCHORS.indexOf(label) === -1 && HEADER_ANCHORS.indexOf(text) === -1) return;
      var r = el.getBoundingClientRect();
      if (r.width && r.height && r.top < 80) anchors.push(el);
    });
    var headerBest = null;
    anchors.forEach(function (anchor) {
      var node = anchor.parentElement;
      for (var up = 0; up < 8 && node && node !== document.body; up++) {
        if (node.querySelector('video')) break;
        var nr = node.getBoundingClientRect();
        if (nr.height > 72) break; // tổ tiên trên chỉ cao thêm
        if (nr.top <= 4 && nr.width >= innerWidth * 0.9 &&
            nr.height >= 40 && nr.height <= 64 &&
            headerAnchorCount(node) >= 2 &&
            !node.querySelector('[aria-label*="tiếng" i], [aria-label*="mute" i], ' +
              '[aria-label*="unmute" i], [aria-label*="sound" i]')) {
          var htext = (node.textContent || '').replace(/\s+/g, ' ').trim();
          var hLogin = /đăng nhập|log in|sign in/i.test(htext) ||
            !!node.querySelector('a[href*="/login"]');
          if (!hLogin) headerBest = node; // khối cao nhất còn thỏa
        }
        node = node.parentElement;
      }
    });
    if (headerBest) mark(headerBest);
    document.querySelectorAll('div, header, nav, section').forEach(function (el) {
      if (el.closest('#vn-reel-tools, #vn-reel-donate, #vn-reel-bookmarks')) return;
      if (el.querySelector('video')) return;
      var r = el.getBoundingClientRect();
      if (!r.width || !r.height) return;
      // Chỉ xét khối sát mép trên/dưới trước khi hỏi computed style.
      var nearTop = r.top <= 4 && r.height <= 96;
      var nearBottom = r.bottom >= innerHeight - 20 && r.top > innerHeight * 0.75 &&
        r.height >= 36 && r.height <= 110;
      if (!nearTop && !nearBottom) return;
      if (r.width < innerWidth * 0.7) return;
      var pos;
      try { pos = getComputedStyle(el).position; } catch (e) { return; }
      if (pos !== 'fixed' && pos !== 'sticky') return;
      var text = (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 300);
      var hasLogin = /đăng nhập|log in|sign in/i.test(text) ||
        !!el.querySelector('a[href*="/login"]');
      var hasMute = !!el.querySelector(
        '[aria-label*="tiếng" i], [aria-label*="mute" i], ' +
        '[aria-label*="unmute" i], [aria-label*="sound" i]');
      if (hasMute) return;
      // Thanh điều hướng dưới: sát đáy, thấp, rộng gần hết màn, nhiều
      // mục điều hướng (Trang chủ/Menu/Thông báo/Trang cá nhân...).
      // Đòi nhãn điều hướng để không giấu nhầm cụm caption/nút tương tác.
      if (r.bottom >= innerHeight - 20 && r.top > innerHeight * 0.75 &&
          r.height >= 36 && r.height <= 110 && r.width >= innerWidth * 0.7) {
        var navLabels = 0;
        el.querySelectorAll('[aria-label]').forEach(function (n) {
          if (/trang chủ|home|menu|thông báo|notifications|trang cá nhân|profile|reels|watch/i
              .test(n.getAttribute('aria-label') || '')) navLabels++;
        });
        var role = el.getAttribute('role') || '';
        if (navLabels >= 2 || role === 'navigation' || role === 'tablist') {
          mark(el);
          return;
        }
      }
      // Header trên: sát đỉnh, thấp, rộng gần hết màn. Có Đăng nhập thì
      // giữ (chưa đăng nhập mà giấu là hết đường vào); còn lại là logo/
      // tìm kiếm/messenger thừa của app chỉ-xem-Reels thì giấu.
      if (r.top <= 4 && r.height <= 96 && r.width >= innerWidth * 0.7 && !hasLogin) {
        if (/mở ứng dụng|open app|use app|get app|facebook/i.test(text) ||
            el.querySelector('[aria-label*="tìm kiếm" i], [aria-label*="search" i], ' +
              '[aria-label*="messenger" i]')) {
          mark(el);
        }
      }
    });
  }


  // Ẩn caption + cột tương tác trên mobile (mặc định BẬT, bật/tắt ở
  // nút gộp ⋯): chỉ ĐÁNH DẤU data-vnreel-desc/actions, CSS theo class
  // trên <html> quyết định ẩn/hiện nên tắt tùy chọn là hiện lại ngay,
  // không cần gỡ dấu. Nhận diện theo aria-label khảo sát thật 17/12:
  // "Thích thước phim của…", "Bình luận về thước phim của…", "Chia sẻ
  // thước phim của…", "Lựa chọn khác cho thước phim của…", "Chọn một
  // cảm xúc" (+ nhãn tiếng Anh dự phòng). KHÔNG đụng pill loa, nút
  // ẩn cuộn video tiếp/trước (vuốt cần), nút của app, panel bình luận.
  var MOBILE_ACTION_RE = /^(thích thước phim|bình luận về thước phim|chia sẻ thước phim|lựa chọn khác cho thước phim|chọn một cảm xúc|like\b.*\b(reel|video)|comment\b.*\b(reel|video)|share\b.*\b(reel|video)|more options\b.*\b(reel|video)|choose a reaction)/i;
  function isMobileActionButton(el) {
    var label = (el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim();
    if (/tiếng|mute|unmute|sound|cuộn sang video|cuộn về video|scroll to (the )?(next|previous)/i.test(label)) return false;
    return MOBILE_ACTION_RE.test(label);
  }
  function inAppOverlay(el) {
    return !!el.closest('#vn-reel-tools, #vn-reel-donate, #vn-reel-bookmarks, ' +
      '#vn-reel-login, .fbmd-download-btn, [role="dialog"]');
  }
  function markMobileActions() {
    document.querySelectorAll('button, [role="button"], a[href]').forEach(function (el) {
      if (inAppOverlay(el) || !isMobileActionButton(el)) return;
      // Leo lên khối rail item (icon + số đếm) nhưng dừng trước khối
      // chứa video/nút tương tác khác để không giấu cả cột lẫn caption.
      var node = el;
      for (var up = 0; up < 4 && node.parentElement; up++) {
        var par = node.parentElement;
        if (par.querySelector('video')) break;
        var pr = par.getBoundingClientRect();
        if (pr.width > 120 || pr.height > 150) break;
        var others = 0;
        par.querySelectorAll('button, [role="button"]').forEach(function (n) {
          if (n !== el && isMobileActionButton(n)) others++;
        });
        if (others) break;
        node = par;
      }
      node.setAttribute('data-vnreel-actions', '1');
    });
  }
  // Khối caption: mỏ neo là nút Theo dõi/Đang theo dõi + dòng caption
  // "… xem thêm". Leo ancestor chọn khối cao nhất còn thỏa: không chứa
  // video, không chứa nút tương tác/pill loa/nút app, cao <= 240px —
  // thường gom đúng avatar + tên tác giả + Theo dõi + caption đáy.
  function markCaptionFrom(anchor) {
    var node = anchor, best = null;
    for (var up = 0; up < 8 && node; up++) {
      if (node === document.body || node === document.documentElement) break;
      if (node.querySelector && node.querySelector('video')) break;
      if (node.querySelector && node.querySelector(
          '#vn-reel-tools, #vn-reel-donate, #vn-reel-login')) break;
      var hasAction = false;
      if (node.querySelectorAll) {
        node.querySelectorAll('button, [role="button"]').forEach(function (n) {
          if (isMobileActionButton(n)) hasAction = true;
        });
      }
      if (hasAction) break;
      var r = node.getBoundingClientRect();
      if (r.height > 240) break; // tổ tiên trên chỉ cao thêm
      if (r.width >= innerWidth * 0.35 && r.height >= 24) best = node;
      node = node.parentElement;
    }
    if (best) best.setAttribute('data-vnreel-desc', '1');
    else anchor.setAttribute('data-vnreel-desc', '1');
  }
  function markMobileCaptions() {
    document.querySelectorAll('button, [role="button"], a[href]').forEach(function (el) {
      if (inAppOverlay(el)) return;
      var text = (el.textContent || '').replace(/\s+/g, ' ').trim();
      var label = (el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim();
      if (/^(theo dõi|đang theo dõi|follow|following)\b/i.test(text) ||
          /^(theo dõi|đang theo dõi|follow|following)\b/i.test(label)) {
        markCaptionFrom(el);
      }
    });
    // Caption đứng riêng không kèm nút Theo dõi trong cùng khối:
    // dòng chữ kết thúc "xem thêm"/"See more" ở nửa dưới màn hình.
    document.querySelectorAll('div, span').forEach(function (el) {
      if (el.childElementCount > 3 || inAppOverlay(el)) return;
      if (el.closest('[data-vnreel-desc="1"]')) return;
      var text = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (text.length < 12 || text.length > 400) return;
      if (!/(xem thêm|see more)$/i.test(text)) return;
      var r = el.getBoundingClientRect();
      if (!r.width || r.top < innerHeight * 0.45 || r.left > innerWidth * 0.6) return;
      markCaptionFrom(el);
    });
  }
  var lastMarkMobileAt = 0;
  function markMobileOverlays() {
    if (!IS_MOBILE || isAuthPath()) return;
    if (!mobileHideCaption() && !mobileHideActions()) return;
    var now = Date.now();
    if (now - lastMarkMobileAt < 900) return;
    lastMarkMobileAt = now;
    if (mobileHideActions()) markMobileActions();
    if (mobileHideCaption()) markMobileCaptions();
  }
  // Nhãn hai nút bật/tắt trong nút gộp mobile theo trạng thái hiện tại.
  function updateMobileToggleButtons() {
    var cap = document.getElementById('vn-reel-caption-label');
    if (cap) cap.textContent = 'Ẩn caption: ' + (mobileHideCaption() ? 'Bật' : 'Tắt');
    var act = document.getElementById('vn-reel-actions-label');
    if (act) act.textContent = 'Ẩn nút tương tác: ' + (mobileHideActions() ? 'Bật' : 'Tắt');
  }
  function toggleMobileCaption() {
    settings.mobileHideCaption = !mobileHideCaption();
    window.__vnReelApplySettings(settings);
    control('toggle-mobile-caption'); // Rust lưu bền + áp lại chính thức
  }
  function toggleMobileActions() {
    settings.mobileHideActions = !mobileHideActions();
    window.__vnReelApplySettings(settings);
    control('toggle-mobile-actions');
  }

  // Giấu cột trái thừa của trang Reels (chữ "Reels" + Dành cho bạn/Đang
  // theo dõi/Trang cá nhân) ở MỌI chế độ kể cả fullscreen F11, và cột
  // phải quảng cáo/bạn bè; nhưng panel bình luận phía phải thì giữ.
  // Cách cũ chỉ leo 6 cấp từ tiêu đề "Reels" và đòi cột rộng <=300px,
  // cao >= nửa màn hình: ở cửa sổ rộng/fullscreen container cột trái
  // thường rộng hơn 300px và chỉ cao theo nội dung (~250px) nên trượt,
  // cột vẫn hiện (bố báo 17/12). Nay nhận diện theo nhiều nhãn cột
  // trái, leo sâu hơn, chọn khối tổ tiên hẹp nhất-nhưng-cao-nhất chứa
  // các nhãn mà không chứa video/ô nhập bình luận, đánh dấu
  // data-vnreel-leftnav để CSS giữ ẩn; tick() gọi lại mỗi 800ms nên
  // Facebook render lại node mới cũng bị ẩn tiếp.
  var LEFTNAV_LABELS = [
    'Reels', 'Dành cho bạn', 'For you', 'Đang theo dõi', 'Following',
    'Trang cá nhân', 'Your profile', 'Profile', 'Đã lưu', 'Saved'
  ];
  function isLeftNavLabel(text) {
    return LEFTNAV_LABELS.indexOf((text || '').trim()) !== -1;
  }
  function hasCommentBox(el) {
    return !!el.querySelector('[contenteditable="true"], [role="textbox"], textarea');
  }
  function hideLeftNavNode(el) {
    el.setAttribute('data-vnreel-leftnav', '1');
    el.style.setProperty('display', 'none', 'important');
  }
  function cleanupColumns() {
    // 1) Gom các "mỏ neo" nhãn cột trái sát mép trái, nửa trên màn hình.
    //    Khổ hẹp nhãn chữ bị rút thành icon thì aria-label vẫn còn.
    //    Không lấy mỏ neo trong panel bình luận/dialog/nút của app.
    var anchors = [];
    var seenAnchor = [];
    document.querySelectorAll(
      'h1, h2, span, a, [role="button"], [role="link"], [aria-label]'
    ).forEach(function (el) {
      if (el.closest('#vn-reel-tools, #vn-reel-donate, #vn-reel-bookmarks, [role="dialog"], [data-vnreel-comments="1"]')) return;
      var label = '';
      var text = (el.textContent || '').trim();
      if (el.childElementCount <= 2 && isLeftNavLabel(text)) label = text;
      else if (isLeftNavLabel(el.getAttribute('aria-label'))) {
        label = (el.getAttribute('aria-label') || '').trim();
      }
      if (!label) return;
      var r = el.getBoundingClientRect();
      if (!r.width || !r.height) return;
      if (r.left > 460 || r.top > innerHeight * 0.6) return;
      if (label === 'Reels' && (r.left > 300 || r.top > 260)) return;
      // Bỏ mỏ neo lồng trong mỏ neo đã lấy (span trong button...).
      for (var i = 0; i < seenAnchor.length; i++) {
        if (seenAnchor[i].contains(el)) return;
      }
      seenAnchor.push(el);
      anchors.push(el);
    });

    if (anchors.length) {
      // Trần bề rộng cột: khổ hẹp là thanh icon ~60-90px, khổ rộng/
      // fullscreen cột nhãn có thể tới ~360-460px; khối chứa cả video
      // thì rộng gần hết cửa sổ nên không bao giờ lọt trần này.
      var maxColWidth = Math.max(150, Math.min(540, innerWidth * 0.42));
      var best = null;
      // Leo từ từng mỏ neo, nhớ khối tổ tiên cao nhất còn thỏa: sát mép
      // trái, hẹp, đủ cao chứa cột, không chứa video, không chứa ô
      // nhập bình luận (phân biệt panel bình luận phía phải), không
      // chứa nút của app, không phải body/main.
      anchors.forEach(function (anchor) {
        var node = anchor.parentElement;
        for (var up = 0; up < 16 && node; up++) {
          if (node === document.body || node === document.documentElement) break;
          if (node.getAttribute && node.getAttribute('role') === 'main') break;
          if (node.querySelector('video')) break;
          if (hasCommentBox(node)) break;
          if (node.querySelector('#vn-reel-tools, #vn-reel-donate')) break;
          var nr = node.getBoundingClientRect();
          if (nr.width > maxColWidth) break; // tổ tiên trên chỉ rộng thêm
          if (nr.left <= 90 && nr.width >= 36 && nr.height >= 80 &&
              nr.right <= innerWidth * 0.58) {
            if (!best || node.contains(best)) best = node;
          }
          node = node.parentElement;
        }
      });
      if (best) {
        hideLeftNavNode(best);
      } else {
        // Dự phòng: container cột quá rộng/khác lạ thì giấu từng khối
        // nhãn một, ít nhất chữ/icon cột trái biến mất.
        anchors.forEach(function (anchor) {
          var node = anchor;
          for (var up = 0; up < 5 && node.parentElement; up++) {
            var p = node.parentElement;
            var pr = p.getBoundingClientRect();
            if (pr.width > maxColWidth || p.querySelector('video') ||
                hasCommentBox(p)) break;
            node = p;
            if (pr.height >= 36) break;
          }
          hideLeftNavNode(node);
        });
      }
    }

    // 2) Complementary: panel bình luận (phía phải, có ô nhập hoặc tiêu
    //    đề Bình luận/Comments, không mang nhãn cột trái) thì hiện;
    //    cột trái/quảng cáo/bạn bè còn lại thì giấu. Cột trái đôi khi
    //    cũng mang role complementary nên phải xét nhãn trước: có nhãn
    //    cột trái + không ô nhập = cột trái, giấu bất kể vị trí.
    document.querySelectorAll('[role="complementary"]').forEach(function (panel) {
      if (panel.querySelector('video')) return;
      var text = (panel.textContent || '').slice(0, 600);
      var hasLeftNav = LEFTNAV_LABELS.slice(1).some(function (label) {
        return text.indexOf(label) !== -1;
      });
      var isComments = !hasLeftNav &&
        (hasCommentBox(panel) || /bình luận|comments/i.test(text));
      if (isComments) {
        panel.removeAttribute('data-vnreel-leftnav');
        panel.setAttribute('data-vnreel-comments', '1');
        panel.style.removeProperty('display');
      } else {
        panel.removeAttribute('data-vnreel-comments');
        hideLeftNavNode(panel);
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
      if (el.closest('#vn-reel-tools, #vn-reel-bookmarks') || el.classList.contains('fbmd-download-btn')) return;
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

  // Video phát TO lấp đầy cửa sổ ở mọi khổ (ngang 1280×720, dọc
  // 420×840, dọc hẹp 320×480, cửa sổ rất thấp): khung chứa của Facebook
  // có max-width/max-height cố định nên cửa sổ co lại là video lọt nhỏ
  // tí giữa màn hình (bố test 17/12). Giãn toàn bộ khung chứa tổ tiên
  // của từng video theo cửa sổ bằng inline style !important (thắng cả
  // style Facebook gắn trực tiếp), bỏ giới hạn cố định; video lấp đầy
  // khung chứa + object-fit: contain nên hình scale tối đa theo chiều
  // chật hơn mà vẫn giữ tỷ lệ gốc, không méo. tick() + sự kiện resize
  // gọi liên tục nên video mới/kéo cửa sổ đều đúng ngay.
  function isScroller(el) {
    if (!el || el === document.body || el === document.documentElement) return false;
    try {
      var oy = getComputedStyle(el).overflowY;
      return (oy === 'auto' || oy === 'scroll') &&
        el.scrollHeight > el.clientHeight + 4;
    } catch (e) { return false; }
  }
  function stretchBox(el, isItem) {
    el.style.setProperty('width', '100%', 'important');
    // Thẻ reel (con trực tiếp của danh sách/khung cuộn) phải cao đúng
    // 100vh: height:100% ở cấp này là 100% chiều cao cả danh sách
    // nhiều reel, sẽ vỡ feed. Các khung trong thẻ thì 100% của thẻ.
    // Chừa dải an toàn 30px ở đáy: giãn đúng 100vh làm thanh tiến độ
    // phát video bị đẩy sát/quá mép dưới, đáy video hơi bị xém
    // (bố báo 17/12). Thẻ reel cao 100vh-30px, khung cuộn cũng vậy
    // (dưới đây) nên snap vẫn khớp từng reel.
    el.style.setProperty('height', isItem ? 'calc(100vh - 30px)' : '100%', 'important');
    el.style.setProperty('box-sizing', 'border-box', 'important');
    if (isItem) {
      el.style.setProperty('margin-top', '0', 'important');
      el.style.setProperty('padding-top', '0', 'important');
      el.style.setProperty('padding-bottom', '0', 'important');
    }
    el.style.setProperty('max-width', 'none', 'important');
    el.style.setProperty('max-height', 'none', 'important');
    el.style.setProperty('min-width', '0', 'important');
    el.style.setProperty('min-height', '0', 'important');
    el.style.setProperty('aspect-ratio', 'auto', 'important');
    el.style.setProperty('flex', '1 1 auto', 'important');
    el.style.setProperty('margin-left', 'auto', 'important');
    el.style.setProperty('margin-right', 'auto', 'important');
  }
  function stretchVideoFrames() {
    document.querySelectorAll('video').forEach(function (v) {
      v.style.setProperty('object-fit', 'contain', 'important');
      v.style.setProperty('width', '100%', 'important');
      v.style.setProperty('height', '100%', 'important');
      v.style.setProperty('max-width', 'none', 'important');
      v.style.setProperty('max-height', 'none', 'important');
      v.style.setProperty('min-width', '0', 'important');
      v.style.setProperty('min-height', '0', 'important');
      v.style.setProperty('background', '#000', 'important');
      // Leo lên các khung chứa chỉ chứa đúng video này (khung overlay,
      // thẻ reel...) và giãn theo cửa sổ. Dừng ở khung cuộn của feed
      // (chứa nhiều reel, giãn nó sẽ vỡ danh sách) — khung cuộn chỉ
      // ép đúng 100vw×100vh; cũng dừng ở body/main (CSS đã lo).
      var node = v.parentElement;
      for (var up = 0; up < 12 && node; up++) {
        if (node === document.body || node === document.documentElement) break;
        if (node.getAttribute && node.getAttribute('role') === 'main') break;
        if (isScroller(node)) {
          node.style.setProperty('width', '100vw', 'important');
          node.style.setProperty('height', 'calc(100vh - 30px)', 'important');
          node.style.setProperty('margin-top', '0', 'important');
          node.style.setProperty('padding-top', '0', 'important');
          node.style.setProperty('box-sizing', 'border-box', 'important');
          node.style.setProperty('max-width', 'none', 'important');
          node.style.setProperty('max-height', 'none', 'important');
          break;
        }
        if (node.querySelectorAll('video').length > 1) break;
        var parent = node.parentElement;
        var isItem = !parent || parent === document.body ||
          (parent.getAttribute && parent.getAttribute('role') === 'main') ||
          isScroller(parent) || parent.querySelectorAll('video').length > 1;
        stretchBox(node, isItem);
        node = parent;
      }
    });
  }
  // Thanh tiến độ phát video (seek bar) của Facebook: role=slider/
  // progressbar nằm đáy khung video. Nếu bị đẩy tràn khỏi đáy màn
  // hình (khung giãn 100vh, mô tả overlay...) thì dịch lên vừa đủ
  // để luôn nhìn + kéo được; transform giữ nguyên khả năng kéo.
  function rescueSeekBars() {
    document.querySelectorAll('[role="slider"], [role="progressbar"]').forEach(function (el) {
      try {
        var r = el.getBoundingClientRect();
        if (!r.width || r.width < 80) return; // slider âm lượng nhỏ, bỏ qua
        if (r.bottom < 0 || r.top > innerHeight) return; // reel khác ngoài màn hình
        var overflow = r.bottom - (innerHeight - 34);
        if (overflow > 0) {
          el.style.setProperty('transform', 'translateY(' + (-overflow) + 'px)', 'important');
          el.setAttribute('data-vnreel-seek', '1');
        } else if (el.getAttribute('data-vnreel-seek')) {
          el.style.removeProperty('transform');
          el.removeAttribute('data-vnreel-seek');
        }
        el.style.setProperty('z-index', '2147483001', 'important');
        el.style.setProperty('pointer-events', 'auto', 'important');
      } catch (e) { /* selector trượt thì thôi */ }
    });
  }
  window.addEventListener('resize', function () {
    if (IS_MOBILE) return; // mobile để feed tự co giãn theo màn hình
    stretchVideoFrames(); rescueSeekBars();
  });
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


  // Đánh dấu/lưu video (nút ⭐ trong nút gộp, menu Xem, Ctrl+B):
  // lưu link reel + tên người đăng/mô tả ngắn + thời gian vào file
  // local phía Rust (bookmarks.json), xem lại qua panel danh sách.
  function currentReelInfo() {
    var v = currentVideo();
    var id = (v ? getVideoId(v) : '') || extractIdFromUrl(location.href);
    if (!id) return null;
    var author = '', caption = '';
    try {
      var vr = v ? v.getBoundingClientRect() : null;
      document.querySelectorAll('a[href]').forEach(function (a) {
        if (author) return;
        var u;
        try { u = new URL(a.href, location.href); } catch (e) { return; }
        if (u.hostname !== 'facebook.com' && !u.hostname.endsWith('.facebook.com')) return;
        if (pathAllowed(u.pathname)) return; // link người đăng/Page
        var text = (a.textContent || '').trim();
        if (!text || text.length > 80) return;
        var r = a.getBoundingClientRect();
        if (!r.width || !r.height) return;
        if (vr && (r.bottom < vr.bottom - innerHeight * 0.5 || r.top > vr.bottom)) return;
        if (vr && r.left > vr.left + vr.width * 0.75) return; // cột nút phải
        author = text;
      });
      var desc = document.querySelector('[data-vnreel-desc="1"]');
      if (desc) caption = (desc.textContent || '').replace(/\s+/g, ' ').trim();
      if (author && caption.indexOf(author) === 0) caption = caption.slice(author.length).trim();
    } catch (e) { /* lấy không được thì lưu link trơn */ }
    var title = [author, caption].filter(Boolean).join(' — ').slice(0, 160);
    return { url: 'https://www.facebook.com/reel/' + id + '/', title: title };
  }
  window.__vnReelBookmarkCurrent = function () {
    var info = currentReelInfo();
    if (!info) { window.__vnReelToast('Không lấy được link video đang xem để đánh dấu.'); return; }
    location.href = 'https://vn-reel.invalid/bookmark-add?url=' +
      encodeURIComponent(info.url) + '&title=' + encodeURIComponent(info.title);
  };
  window.__vnReelOpenBookmarks = function () {
    location.href = 'https://vn-reel.invalid/bookmark-list';
  };
  function closeBookmarks() {
    var p = document.getElementById('vn-reel-bookmarks');
    if (p) p.remove();
  }
  // Rust đẩy danh sách qua đây (menu Xem → Video đã đánh dấu…, và sau
  // mỗi lần xóa để panel tự làm mới).
  window.__vnReelShowBookmarks = function (items) {
    closeBookmarks();
    if (!document.body) return;
    items = Array.isArray(items) ? items : [];
    var panel = document.createElement('div');
    panel.id = 'vn-reel-bookmarks';
    var head = document.createElement('div');
    head.className = 'vnreel-bm-head';
    var title = document.createElement('span');
    title.className = 'vnreel-bm-title';
    title.textContent = '⭐ Video đã đánh dấu (' + items.length + ')';
    var close = document.createElement('button');
    close.type = 'button';
    close.className = 'vnreel-bm-close';
    close.textContent = '✕';
    close.title = 'Đóng (Esc)';
    close.onclick = function (e) { e.stopPropagation(); closeBookmarks(); };
    head.appendChild(title);
    head.appendChild(close);
    panel.appendChild(head);
    var list = document.createElement('div');
    list.className = 'vnreel-bm-list';
    if (!items.length) {
      var empty = document.createElement('div');
      empty.className = 'vnreel-bm-empty';
      empty.textContent = 'Chưa có video nào được đánh dấu. Đang xem video hay thì bấm nút ⭐ Đánh dấu video trong nút gộp ⋯ góc dưới phải, hoặc nhấn Ctrl+B.';
      list.appendChild(empty);
    }
    items.forEach(function (item) {
      var row = document.createElement('div');
      row.className = 'vnreel-bm-item';
      var open = document.createElement('button');
      open.type = 'button';
      open.className = 'vnreel-bm-open';
      open.title = 'Xem lại video này';
      var name = document.createElement('span');
      name.className = 'vnreel-bm-name';
      name.textContent = item.title || item.url;
      var date = document.createElement('span');
      date.className = 'vnreel-bm-date';
      var when = item.saved_at ? new Date(item.saved_at * 1000) : null;
      date.textContent = when && !isNaN(when)
        ? 'Lưu ' + when.toLocaleString('vi-VN') : item.url;
      open.appendChild(name);
      open.appendChild(date);
      open.onclick = function (e) {
        e.stopPropagation();
        if (/^https:\/\/(www\.)?facebook\.com\/reel\/\d+\/?$/.test(item.url || '')) {
          closeBookmarks();
          location.href = item.url;
        } else {
          window.__vnReelToast('Link đã lưu không hợp lệ.');
        }
      };
      var del = document.createElement('button');
      del.type = 'button';
      del.className = 'vnreel-bm-del';
      del.textContent = '🗑';
      del.title = 'Xóa khỏi danh sách';
      del.onclick = function (e) {
        e.stopPropagation();
        location.href = 'https://vn-reel.invalid/bookmark-remove?url=' +
          encodeURIComponent(item.url || '');
      };
      row.appendChild(open);
      row.appendChild(del);
      list.appendChild(row);
    });
    panel.appendChild(list);
    if (items.length) {
      var foot = document.createElement('div');
      foot.className = 'vnreel-bm-foot';
      var clear = document.createElement('button');
      clear.type = 'button';
      clear.className = 'vnreel-bm-clear';
      clear.textContent = 'Xóa tất cả';
      clear.onclick = function (e) {
        e.stopPropagation();
        // Rust hỏi xác nhận trước khi xóa thật.
        location.href = 'https://vn-reel.invalid/bookmark-clear';
      };
      foot.appendChild(clear);
      panel.appendChild(foot);
    }
    document.body.appendChild(panel);
  };

  // Tự lướt video tiếp theo khi phát hết (bật/tắt từ menu Xem).
  // Facebook tự loop nên 'ended' thường không bắn. Cơ chế cũ hụt vì:
  // tick 800ms mà ngưỡng sát cuối chỉ 0,4s (video quay vòng trước khi
  // kịp kiểm), 'ended' bị chặn bởi điều kiện paused, khóa chống trùng
  // cấm lướt lại vĩnh viễn nếu lần lướt trước trượt, và scrollByPage
  // cuộn document trong khi Reels cuộn trong khung riêng.
  // Nay: kiểm mỗi 200ms + timeupdate, phát hiện currentTime chạm cuối
  // HOẶC nhảy ngược về đầu sau khi đã sát cuối (quay vòng), cooldown
  // 2,5s chống lướt đôi nhưng hết cooldown video còn đó quay vòng nữa
  // thì lướt tiếp được.
  var autoNextCooldownUntil = 0;
  var videoClock = new WeakMap(); // video -> {src, lastTime, nearEnd}
  // Chuyển video kề: ưu tiên bấm đúng nút ẩn của Facebook trên giao
  // diện touch (khảo sát 17/12: aria-label "Cuộn sang video tiếp
  // theo" / "Cuộn về video trước đó") — nút của chính Facebook nên
  // feed snap đúng 1 video, không lệch. Không có nút (đổi nhãn/giao
  // diện desktop) thì fallback cuộn khung feed đúng 1 màn hình.
  function navigateVideo(dir) {
    var labels = dir > 0
      ? ['cuộn sang video tiếp theo', 'scroll to next video',
         'video tiếp theo', 'next video']
      : ['cuộn về video trước đó', 'scroll to previous video',
         'video trước đó', 'previous video'];
    var btns = document.querySelectorAll('[aria-label]');
    for (var i = 0; i < labels.length; i++) {
      for (var j = 0; j < btns.length; j++) {
        var label = (btns[j].getAttribute('aria-label') || '')
          .replace(/\s+/g, ' ').trim().toLowerCase();
        if (label !== labels[i]) continue;
        if (btns[j].disabled ||
            btns[j].getAttribute('aria-disabled') === 'true') continue;
        btns[j].click();
        return;
      }
    }
    scrollByPage(dir);
  }
  function advanceToNextVideo() {
    navigateVideo(1);
  }
  function maybeAutoNext(force) {
    if (!settings.autoNext) return; // mobile cũng tự lướt nếu bố bật
    var v = currentVideo();
    if (!v || !isFinite(v.duration) || v.duration < 1.5) return;
    var clock = videoClock.get(v);
    if (!clock || clock.src !== (v.currentSrc || '')) {
      clock = { src: v.currentSrc || '', lastTime: v.currentTime, nearEnd: false };
      videoClock.set(v, clock);
    }
    var t = v.currentTime;
    var wrapped = clock.nearEnd && t < clock.lastTime - 1 && t < 2;
    if (t >= v.duration - 1.2) clock.nearEnd = true;
    clock.lastTime = t;
    if (Date.now() < autoNextCooldownUntil) return;
    var atEnd = t >= v.duration - 0.15 && !v.paused;
    if (!force && !wrapped && !atEnd) return;
    clock.nearEnd = false;
    autoNextCooldownUntil = Date.now() + 2500;
    advanceToNextVideo();
  }
  document.addEventListener('ended', function () { maybeAutoNext(true); }, true);
  document.addEventListener('timeupdate', function () { maybeAutoNext(false); }, true);
  setInterval(function () { maybeAutoNext(false); }, 200);

  function scrollByPage(dir) {
    // Ưu tiên khung cuộn thật của feed; không có mới cuộn document.
    var v = currentVideo();
    var node = v ? v.parentElement : null;
    while (node && node !== document.body) {
      if (isScroller(node)) {
        try { node.style.scrollSnapType = 'y proximity'; } catch (e) { /* bỏ qua */ }
        node.scrollBy({ top: dir * node.clientHeight, behavior: 'smooth' });
        return;
      }
      node = node.parentElement;
    }
    var scroller = document.scrollingElement || document.documentElement;
    scroller.scrollBy({ top: dir * innerHeight, behavior: 'smooth' });
  }

  // Vuốt lên/xuống chuyển video trên mobile (bố báo APK chưa có thao
  // tác vuốt): touchstart/touchend ngưỡng 50px, vuốt phải trội dọc
  // hơn ngang để phân biệt chạm/kéo ngang. Vuốt lên = video tiếp,
  // vuốt xuống = video trước, cuộn khung feed đúng 1 chiều cao màn
  // hình (scrollByPage, snap mượt). Không chặn vuốt khi panel bình
  // luận/đánh dấu/dialog đang mở, không bắt đầu vuốt từ nút tương
  // tác/link/ô nhập/nút của app. Listener passive, không
  // preventDefault: feed touch tự cuộn được sẵn thì nó tự cuộn và
  // handler thấy scrollTop đã đổi nên không cuộn thêm kẻo nhảy 2 video.
  if (IS_MOBILE) {
    var swipeStart = null;
    function feedScrollTop() {
      var v = currentVideo();
      var node = v ? v.parentElement : null;
      while (node && node !== document.body) {
        if (isScroller(node)) return node.scrollTop;
        node = node.parentElement;
      }
      var se = document.scrollingElement || document.documentElement;
      return se ? se.scrollTop : 0;
    }
    function swipeBlocked(target) {
      if (document.getElementById('vn-reel-bookmarks')) return true;
      // Panel bình luận/dialog ĐANG HIỆN mới chặn vuốt; node dialog ẩn
      // sẵn trong DOM của Facebook thì không tính.
      var panels = document.querySelectorAll('[role="dialog"], [data-vnreel-comments="1"]');
      for (var i = 0; i < panels.length; i++) {
        var pr = panels[i].getBoundingClientRect();
        if (pr.width > 80 && pr.height > 80) return true;
      }
      if (!target || !target.closest) return true;
      // Vuốt bắt đầu trên chính video (kể cả lớp Pause/Play phủ video)
      // là vuốt chính, không chặn; chỉ chặn nút/link/ô nhập thật.
      if (target.closest('video')) return false;
      var playBtn = target.closest('[aria-label]');
      if (playBtn && /^(pause|play|tạm dừng|phát|nhấn để bật tiếng)$/i.test(
          (playBtn.getAttribute('aria-label') || '').trim())) return false;
      return !!target.closest(
        '#vn-reel-tools, #vn-reel-donate, #vn-reel-bookmarks, ' +
        'button, a, [role="button"], [role="link"], input, textarea, ' +
        '[contenteditable="true"], [role="textbox"], [role="slider"]');
    }
    document.addEventListener('touchstart', function (e) {
      swipeStart = null;
      if (!e.touches || e.touches.length !== 1) return;
      if (swipeBlocked(e.target)) return;
      var t = e.touches[0];
      swipeStart = { x: t.clientX, y: t.clientY, at: Date.now(),
        scrollTop: feedScrollTop() };
    }, { passive: true, capture: true });
    document.addEventListener('touchend', function (e) {
      if (!swipeStart || !e.changedTouches || !e.changedTouches.length) {
        swipeStart = null; return;
      }
      var start = swipeStart;
      swipeStart = null;
      if (Date.now() - start.at > 1200) return; // kéo giữ lâu: không phải vuốt
      var t = e.changedTouches[0];
      var dy = start.y - t.clientY; // dương = vuốt lên
      var dx = t.clientX - start.x;
      if (Math.abs(dy) < 50) return; // chạm/vuốt ngắn: để Facebook xử lý
      if (Math.abs(dy) < Math.abs(dx) * 1.5) return; // trội ngang
      // Feed đã tự cuộn theo ngón tay rồi thì thôi, tránh nhảy 2 video.
      if (Math.abs(feedScrollTop() - start.scrollTop) > 40) return;
      // Ưu tiên nút ẩn "Cuộn sang/về video…" của Facebook, fallback
      // cuộn feed 1 màn hình (navigateVideo tự lo).
      navigateVideo(dy > 0 ? 1 : -1);
    }, { passive: true, capture: true });
    document.addEventListener('touchcancel', function () {
      swipeStart = null;
    }, { passive: true, capture: true });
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
    var icon = document.getElementById('vn-reel-mute-icon');
    var label = document.getElementById('vn-reel-mute-label');
    if (icon) icon.textContent = muted ? '\uD83D\uDD07' : '\uD83D\uDD0A';
    else b.textContent = muted ? '\uD83D\uDD07' : '\uD83D\uDD0A';
    if (label) label.textContent = muted ? 'Bật âm thanh' : 'Tắt âm thanh';
    b.title = muted ? 'Bật âm thanh (M)' : 'Tắt âm thanh (M)';
  }
  function toggleMute() {
    var v = currentVideo();
    if (!v) { window.__vnReelToast('Không thấy video đang xem.'); return; }
    v.muted = !v.muted;
    if (!v.muted && v.volume === 0) v.volume = 1;
    updateMuteButton();
  }
  // Một nút tròn duy nhất góc dưới phải; bấm sổ dọc 6 nút con kèm nhãn
  // chữ, bấm lại hoặc bấm ra ngoài thì thu gọn. Mặc định thu gọn mỗi
  // lần mở app (không nhớ trạng thái mở). Phím tắt cũ giữ nguyên.
  var toolsOpen = false;
  function setToolsOpen(open) {
    toolsOpen = !!open;
    var box = document.getElementById('vn-reel-tools');
    if (box) box.classList.toggle('vnreel-open', toolsOpen);
    var main = document.getElementById('vn-reel-tools-main');
    if (main) {
      main.title = toolsOpen ? 'Thu gọn công cụ' : 'Công cụ VN Reel';
      main.setAttribute('aria-expanded', toolsOpen ? 'true' : 'false');
    }
    if (toolsOpen) { updateMuteButton(); updateMobileToggleButtons(); }
  }
  // Nút mời cafe hình hộp quà 🎁 góc dưới trái (bố dặn 17/12): bấm mở trình
  // duyệt mặc định tới donate.so1.asia qua Rust (host nội bộ, URL cố
  // định phía Rust). Bật/tắt ở menu Xem, mặc định hiện.
  function ensureDonateButton() {
    if (!document.body || document.getElementById('vn-reel-donate')) return;
    var b = document.createElement('button');
    b.type = 'button';
    b.id = 'vn-reel-donate';
    b.textContent = '\u{1F381}';
    b.title = 'Mời tác giả ly cafe';
    b.setAttribute('aria-label', 'Mời tác giả ly cafe');
    b.onclick = function (e) {
      e.preventDefault();
      e.stopPropagation();
      // Tạm dừng video trước khi mở trình duyệt ngoài: giảm bộ nhớ,
      // tránh Android giết app khi chuyển sang Chrome (crash 17/12).
      try { var v = currentVideo(); if (v && !v.paused) v.pause(); } catch (err) { /* bỏ qua */ }
      control('donate');
    };
    document.body.appendChild(b);
  }
  function ensureButtons() {
    if (isAuthPath()) { removeAppOverlaysForAuth(); return; }
    if (IS_MOBILE && loginWallActive) return; // tường đăng nhập: không mọc lại lớp phủ
    ensureDonateButton();
    if (document.getElementById('vn-reel-tools')) return;
    if (!document.body) return;
    var box = document.createElement('div');
    box.id = 'vn-reel-tools';
    var menu = document.createElement('div');
    menu.id = 'vn-reel-tools-menu';
    // [icon, nhãn, title, hành động, id nút, id icon, id nhãn, giữ menu mở]
    [['\u2190', 'Quay lại', 'Quay lại (Alt+\u2190)', goBack],
     ['\u2302', 'Về Reels', 'Về Reels — làm mới sạch (Alt+Home)', goHome],
     ['\uD83D\uDD07', 'Bật âm thanh', 'Bật âm thanh (M)', toggleMute,
      'vn-reel-mute-btn', 'vn-reel-mute-icon', 'vn-reel-mute-label', true],
     ['\u2B07', 'Tải video', 'Tải video đang xem (Ctrl+S)',
      function () { window.__vnReelDownloadCurrent(); }],
     ['\u2B50', 'Đánh dấu video', 'Đánh dấu video này để xem lại (Ctrl+B)',
      function () { window.__vnReelBookmarkCurrent(); }],
     ['\uD83D\uDD16', 'Video đã đánh dấu', 'Mở danh sách video đã đánh dấu',
      function () { window.__vnReelOpenBookmarks(); }],
     ['\uD83D\uDCAC', 'Ẩn caption', 'Ẩn/hiện caption và tên tác giả',
      toggleMobileCaption,
      'vn-reel-caption-btn', 'vn-reel-caption-icon', 'vn-reel-caption-label', true],
     ['\u2764', 'Ẩn nút tương tác', 'Ẩn/hiện Thích, Bình luận, Chia sẻ',
      toggleMobileActions,
      'vn-reel-actions-btn', 'vn-reel-actions-icon', 'vn-reel-actions-label', true],
     ['\u27F3', 'Xoay ngang/dọc', 'Xoay ngang/dọc (Ctrl+O)',
      function () { control('rotate'); }],
     ['\u26F6', 'Toàn màn hình', 'Toàn màn hình (F / F11)',
      function () { control('fullscreen'); }]]
    // Mobile không có xoay cửa sổ/toàn màn hình kiểu desktop: bỏ 2 nút
    // đó khỏi menu gộp. Ngược lại 2 nút ẩn caption/tương tác chỉ có
    // trên mobile (desktop đã có menu Xem).
    .filter(function (cfg) {
      if (IS_MOBILE) return cfg[1] !== 'Xoay ngang/dọc' && cfg[1] !== 'Toàn màn hình';
      return cfg[1] !== 'Ẩn caption' && cfg[1] !== 'Ẩn nút tương tác';
    })
    .forEach(function (cfg) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'vnreel-tool-btn';
      if (cfg[4]) b.id = cfg[4];
      b.title = cfg[2];
      var icon = document.createElement('span');
      icon.className = 'vnreel-tool-icon';
      if (cfg[5]) icon.id = cfg[5];
      icon.textContent = cfg[0];
      var label = document.createElement('span');
      label.className = 'vnreel-tool-label';
      if (cfg[6]) label.id = cfg[6];
      label.textContent = cfg[1];
      b.appendChild(icon);
      b.appendChild(label);
      b.onclick = function (e) {
        e.preventDefault();
        e.stopPropagation();
        cfg[3]();
        // Nút loa giữ menu mở để thấy icon 🔇/🔊 đổi trạng thái;
        // các nút còn lại bấm xong thu gọn cho màn hình sạch.
        if (!cfg[7]) setToolsOpen(false);
      };
      menu.appendChild(b);
    });
    var main = document.createElement('button');
    main.type = 'button';
    main.id = 'vn-reel-tools-main';
    main.textContent = '\u22EF';
    main.title = 'Công cụ VN Reel';
    main.setAttribute('aria-label', 'Công cụ VN Reel');
    main.setAttribute('aria-expanded', 'false');
    main.onclick = function (e) {
      e.preventDefault();
      e.stopPropagation();
      setToolsOpen(!toolsOpen);
    };
    box.appendChild(menu);
    box.appendChild(main);
    document.body.appendChild(box);
    setToolsOpen(false);
    if (!window.__vnReelToolsOutsideBound) {
      window.__vnReelToolsOutsideBound = true;
      document.addEventListener('click', function (e) {
        if (!toolsOpen) return;
        if (e.target && e.target.closest && e.target.closest('#vn-reel-tools')) return;
        setToolsOpen(false);
      }, true);
    }
    updateMuteButton();
  }

  function tick() {
    if (IS_MOBILE && isAuthPath()) { removeAppOverlaysForAuth(); return; }
    ensureStyle();
    ensureBuildStamp();
    if (IS_MOBILE && handleLoginWall()) { guardPath(); return; }
    ensureButtons();
    updateMuteButton();
    scanVideos();
    guardPath();
    armBackSentinel();
    if (IS_MOBILE) { hideMobileChrome(); markMobileOverlays(); trimOffscreenVideos(); return; }
    cleanupColumns();
    if (settings.hideDescription) markDescriptions();
    if (settings.hideActions) markActions();
    applyPlaybackRate();
    stretchVideoFrames();
    rescueSeekBars();
    applyVolumeToNewVideo();
    maybeAutoNext();
  }
  function watch() {
    window.__vnReelApplySettings(settings);
    finishHomeReset();
    tick();
    try {
      new MutationObserver(function () { ensureStyle(); ensureButtons(); })
        .observe(document.documentElement, { childList: true, subtree: false });
      // Mobile: header touch có thể render lại sau mỗi lần feed nạp
      // thêm reel — observer sâu gọi hideMobileChrome (tự tiết lưu
      // 1,2s bên trong nên không quét DOM liên tục gây giật).
      if (IS_MOBILE) {
        new MutationObserver(function () { scheduleMobileMaintenance(); })
          .observe(document.documentElement, { childList: true, subtree: true });
      }
    } catch (e) { /* bỏ qua, CSS tĩnh vẫn áp */ }
    setInterval(tick, IS_MOBILE ? 1600 : 800);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', watch);
  } else {
    watch();
  }

  document.addEventListener('keydown', function (e) {
    var t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (e.key === 'F11') { e.preventDefault(); control('fullscreen'); return; }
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
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === 'B' || e.key === 'b')) {
      e.preventDefault(); window.__vnReelBookmarkCurrent(); return;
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
        if (document.getElementById('vn-reel-bookmarks')) closeBookmarks();
        else control('exit-fullscreen');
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
    // Feed touch nạp sẵn ~6 reel và URL /reel/ không mang ID video đang
    // xem: link reel đầu tiên trong DOM rất dễ là của reel khác. Leo
    // từng cấp tổ tiên, chỉ nhận link nằm chồng lấp khung video đang
    // xem (cùng thẻ reel), dừng ở cấp đầu tiên có link như vậy.
    var vr = video.getBoundingClientRect();
    var node = video.parentElement;
    for (var up = 0; up < 10 && node && node !== document.body; up++) {
      var links = node.querySelectorAll ? node.querySelectorAll('a[href]') : [];
      for (var i = 0; i < links.length; i++) {
        var id = extractIdFromUrl(links[i].href);
        if (!id) continue;
        var r = links[i].getBoundingClientRect();
        var overlapY = Math.min(r.bottom, vr.bottom) - Math.max(r.top, vr.top);
        if (!r.width || overlapY > 0) return id;
      }
      node = node.parentElement;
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
    // Props/fiber mang videoID thường gắn ở thẻ video hoặc khung chứa
    // gần nhất của đúng reel đó — xét video rồi leo tối đa 4 cấp.
    var node = video;
    for (var up = 0; up < 5 && node; up++) {
      try {
        var keys = Object.keys(node).filter(function (key) {
          return key.startsWith('__reactProps$') || key.startsWith('__reactFiber$');
        });
        for (var i = 0; i < keys.length; i++) {
          var result = deepFindVideoId(node[keys[i]]);
          if (result) return result;
        }
      } catch (e) { /* bỏ qua */ }
      node = node.parentElement;
    }
    return '';
  }
  function findVideoIdFromDomAttrs(video) {
    // m/touch không chắc có React props như Comet www: quét thuộc tính
    // data-* và HTML của thẻ reel chứa video (giới hạn vài cấp tổ tiên,
    // chỉ nhận ID trong ngữ cảnh reel/video rõ ràng).
    var node = video;
    for (var up = 0; up < 6 && node; up++) {
      try {
        var attrs = ['data-video-id', 'data-videoid', 'data-id'];
        for (var i = 0; i < attrs.length; i++) {
          var v = node.getAttribute && node.getAttribute(attrs[i]);
          if (v && /^\d{8,}$/.test(v)) return v;
        }
        var html = (node.outerHTML || '').slice(0, 200000);
        var m = html.match(/\/reel\/(\d{8,})/) ||
          html.match(/"videoID"\s*:\s*"?(\d{8,})/) ||
          html.match(/video_id[=:"']+(\d{8,})/);
        if (m && m[1]) return m[1];
      } catch (e) { /* bỏ qua */ }
      node = node.parentElement;
    }
    return '';
  }
  function getVideoId(video) {
    // URL /reel/ trên touch không có ID reel đang xem nên không trông
    // vào location: ưu tiên React props của đúng video, rồi link DOM
    // chồng lấp khung video, thuộc tính/HTML thẻ reel, cuối cùng mới
    // tới ID trên URL (desktop mở thẳng /reel/<id>/).
    var methods = [
      function () { return findVideoIdFromReact(video); },
      function () { return findVideoIdFromLinks(video); },
      function () { return findVideoIdFromDomAttrs(video); },
      function () { return extractIdFromUrl(location.href); }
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
    // m/touch không phải Comet: không có require('DTSGInitialData').
    // Token vẫn nằm trong HTML/script trang dưới vài dạng tên khác.
    try {
      var html = document.documentElement.innerHTML;
      var patterns = [
        /"DTSGInitialData"\s*,\s*\[\]\s*,\s*\{"token"\s*:\s*"([^"]+)"/,
        /"DTSGInitData"\s*,\s*\[\]\s*,\s*\{"token"\s*:\s*"([^"]+)"/,
        /name="fb_dtsg"\s+value="([^"]+)"/,
        /"fb_dtsg"\s*:\s*"([^"]+)"/,
        /\{"token"\s*:\s*"(AQ[^"]+)"\s*,\s*"async_get_token"/
      ];
      for (var i = 0; i < patterns.length; i++) {
        var m = html.match(patterns[i]);
        if (m && m[1]) return m[1];
      }
    } catch (e) { /* bỏ qua */ }
    return '';
  }
  function getLsdToken() {
    try {
      var input = document.querySelector('input[name="lsd"]');
      if (input && input.value) return input.value;
      var m = document.documentElement.innerHTML
        .match(/"LSD"\s*,\s*\[\]\s*,\s*\{"token"\s*:\s*"([^"]+)"/);
      if (m && m[1]) return m[1];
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
    body.set('__a', '1');
    var lsd = getLsdToken();
    if (lsd) body.set('lsd', lsd);
    // doc_id này là query Comet của www: endpoint m/touch có thể từ
    // chối. Thử origin hiện tại trước (cùng origin, cookie phiên sẵn),
    // rồi www (khác origin, có thể bị CORS chặn — lỗi thì bỏ qua).
    var origins = [location.origin];
    if (location.origin !== 'https://www.facebook.com') {
      origins.push('https://www.facebook.com');
    }
    var attempt = function (idx) {
      return graphqlAt(origins[idx], body).catch(function (err) {
        if (idx + 1 < origins.length) return attempt(idx + 1);
        throw err;
      });
    };
    return attempt(0);
  }
  function graphqlAt(origin, body) {
    return fetch(origin + '/api/graphql/', {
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

  function unescapeFbUrl(url) {
    return String(url || '')
      .replace(/\\\//g, '/').replace(/\\u0026/g, '&')
      .replace(/&amp;/g, '&');
  }
  function findPlayableUrlInText(text) {
    var keys = ['playable_url_quality_hd', 'playable_url',
      'browser_native_hd_url', 'browser_native_sd_url'];
    for (var i = 0; i < keys.length; i++) {
      var re = new RegExp('"' + keys[i] + '"\\s*:\\s*"([^"]+)"');
      var m = String(text || '').match(re);
      if (m && m[1]) {
        var url = unescapeFbUrl(m[1]);
        if (isHttpUrl(url)) return url;
      }
    }
    return '';
  }
  function fetchReelPageUrl(videoId) {
    // Dự phòng khi GraphQL chết trên m/touch: tải HTML trang reel/watch
    // bằng cookie phiên sẵn rồi bóc playable_url trong script nhúng.
    var paths = ['/reel/' + videoId + '/', '/watch/?v=' + videoId];
    var origins = [location.origin];
    if (location.origin !== 'https://www.facebook.com') {
      origins.push('https://www.facebook.com');
    }
    var urls = [];
    origins.forEach(function (o) {
      paths.forEach(function (p) { urls.push(o + p); });
    });
    var attempt = function (idx) {
      if (idx >= urls.length) return Promise.reject(new Error('no-page-url'));
      return fetch(urls[idx], { credentials: 'include' })
        .then(function (r) { return r.text(); })
        .then(function (text) {
          var url = findPlayableUrlInText(text);
          if (isHttpUrl(url)) return url;
          return attempt(idx + 1);
        })
        .catch(function () { return attempt(idx + 1); });
    };
    return attempt(0);
  }
  function findFbcdnMp4Url() {
    // Dự phòng cuối: URL mp4 fbcdn player đã tải thật, lộ qua
    // performance entries hoặc DOM (source/meta/data-src). Bỏ đoạn
    // DASH .m4s (chỉ là mảnh), ưu tiên file mp4 nguyên vẹn mới nhất.
    var candidates = [];
    try {
      performance.getEntriesByType('resource').forEach(function (e) {
        if (/fbcdn\.net/i.test(e.name) && /\.mp4(\?|$)/i.test(e.name)) {
          candidates.push(e.name);
        }
      });
    } catch (e) { /* bỏ qua */ }
    try {
      document.querySelectorAll('source[src], meta[property="og:video"], [data-src]')
        .forEach(function (el) {
          var u = el.getAttribute('src') || el.getAttribute('content') ||
            el.getAttribute('data-src') || '';
          if (/fbcdn\.net/i.test(u) && /\.mp4(\?|$)/i.test(u)) candidates.push(u);
        });
    } catch (e) { /* bỏ qua */ }
    for (var i = candidates.length - 1; i >= 0; i--) {
      // Gỡ tham số cắt đoạn byte để lấy file đầy đủ nếu có.
      var clean = candidates[i]
        .replace(/([?&])(bytestart|byteend)=\d+&?/g, '$1')
        .replace(/[?&]$/, '');
      if (isHttpUrl(clean)) return clean;
    }
    return '';
  }

  function resolveVideoUrl(video) {
    var currentSrc = video.currentSrc || video.src || '';
    var videoId = getVideoId(video);
    var friendly = function () {
      throw new Error('Chưa lấy được link gốc của video này. ' +
        'Hãy phát lại video vài giây rồi bấm tải lại nhé.');
    };
    var tryFallbacks = function () {
      var fbcdn = findFbcdnMp4Url();
      if (isHttpUrl(fbcdn)) {
        return { url: fbcdn, videoId: videoId, source: 'fbcdn' };
      }
      if (isHttpUrl(currentSrc)) {
        return { url: currentSrc, videoId: videoId, source: 'currentSrc' };
      }
      return friendly();
    };
    if (!videoId) return Promise.resolve().then(tryFallbacks);
    return facebookGraphQL(videoId).then(function (result) {
      var url = findPlayableUrl(result);
      if (isHttpUrl(url)) return { url: url, videoId: videoId, source: 'graphql' };
      throw new Error('graphql-no-url');
    }).catch(function () {
      return fetchReelPageUrl(videoId).then(function (url) {
        return { url: url, videoId: videoId, source: 'page' };
      }).catch(function () { return tryFallbacks(); });
    });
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

  var lastMobileScanAt = 0;
  function scanVideos() {
    if (isAuthPath()) { if (IS_MOBILE) removeAppOverlaysForAuth(); return; }
    if (IS_MOBILE) {
      // Mobile: MỘT nút tải duy nhất trên video ĐANG XEM, không gắn mọi
      // video trong feed (ảnh bố test: nút tải xếp chồng khắp màn hình).
      // Vuốt sang video khác thì nút tự chuyển theo; tiết lưu 400ms vì
      // MutationObserver bắn liên tục khi feed mobile render.
      var now = Date.now();
      if (now - lastMobileScanAt < 900) return;
      lastMobileScanAt = now;
      var cur = currentVideo();
      var keep = cur ? videoButtons.get(cur) : null;
      document.querySelectorAll('.fbmd-download-btn').forEach(function (b) {
        if (b !== keep) b.remove();
      });
      if (cur) {
        processedVideos.add(cur);
        createDownloadButton(cur);
      }
      return;
    }
    document.querySelectorAll('video').forEach(function (video) {
      var btn = videoButtons.get(video);
      if (processedVideos.has(video) && btn && btn.isConnected) return;
      processedVideos.add(video);
      createDownloadButton(video);
    });
  }
  try {
    new MutationObserver(function () {
      if (IS_MOBILE) scheduleMobileMaintenance();
      else scanVideos();
    }).observe(document.documentElement, { childList: true, subtree: true });
  } catch (e) { /* tick() vẫn quét định kỳ */ }
})();
