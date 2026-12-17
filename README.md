# VN Reel

A desktop app **only for watching Facebook Reels** — it opens
[facebook.com/reel](https://www.facebook.com/reel/) in a **landscape,
PC-style window** (1280×720 by default), hides Facebook's navigation
bars/side columns, and blocks wandering off to other parts of Facebook.
Not affiliated with Meta.

- Tauri 2 (Rust + system webview), no JS framework.
- Keeps your Facebook login session; remembers window size/position, the
  chosen landscape/portrait shape, and every feature toggle.
- **Rotate landscape/portrait**: ⟳ button in the floating bottom-right menu, View →
  Xoay ngang/dọc menu, or Ctrl+O — toggles 1280×720 ↔ 420×840 around the
  window center. Portrait can be narrowed to 320px, phone-style.
- **Fullscreen**: ⛶ button in the floating menu, View menu, F or F11; exit with
  Esc/F11; hides the title bar and menu bar, video only. Portrait video fills the screen height, centered on black,
  never stretched or distorted.
- **Back / Reels home**: ← and ⌂ buttons in the floating menu, View menu,
  or Alt+← / Alt+Home. Reels home reloads /reel/ cleanly from scratch
  (clears glitchy UI, keeps login + settings). Clicking a creator's
  name/avatar no longer jumps to their profile.
- **Always on top** (View menu, Ctrl+T): pins the app above other windows.
- **Comments**: click a video's comment icon to open the comment panel.
- **Hide video description** (View menu, Ctrl+D): hides creator
  name/caption/hashtags for a clean screen.
- **Hide action buttons** (View menu, Ctrl+Shift+H): clean mode — hides
  the like/comment/share column and Facebook's up/down buttons, leaving
  only the video; combines with hide description. Turn it off to read
  comments.
- **Auto next video** (View menu, Ctrl+Shift+N): scrolls to the next
  video when the current one finishes (including when Facebook loops it).
- **Video fills the window**: resizing the window in any orientation
  scales the picture as large as the window allows, keeping its
  original aspect ratio.
- **Coffee button** 🎁 at the bottom left: opens https://donate.so1.asia
  in the default browser; toggle it in the View menu.
- **Playback speed** (View → Tốc độ phát menu, < > keys): 0.5×, 0.75×,
  1×, 1.25×, 1.5×, 2×; applies to the current and following videos and
  is remembered.
- **Capture frame** (View menu, Ctrl+Shift+S): saves a PNG of the current
  video frame to your chosen save folder (Pictures by default). If Facebook blocks reading the
  frame (cross-origin canvas) the app reports the error instead of
  saving a broken image.
- **Copy current reel link** (View menu, Ctrl+Shift+C).
- **Bookmark videos to watch later**: ⭐ button in the floating menu,
  View → Bookmark this video, or Ctrl+B — saves the reel link, author/
  short caption and time to a local app file; duplicates are reported.
  View → **Bookmarked videos…** (or the 🔖 floating-menu button) opens
  the list panel: click to watch again, 🗑 deletes one, clear-all asks
  first. **Export/Import bookmarks** (View menu) as JSON or HTML
  bookmark files to move the list to another machine.
- **Sound**: the 🔇/🔊 button in the floating menu (or the M key)
  toggles sound for the current video; **Ctrl+↑/Ctrl+↓** adjusts volume
  (shows a percentage, remembered); Facebook's own mute button at the
  top-right of the video stays clickable as usual.
- **Download video**: per-video download button (top-right of the video,
  below Facebook's mute button),
  ⬇ button in the floating menu, View menu, or Ctrl+S. The mechanism comes from
  TungLV's **Facebook Media Downloader** userscript: it prefers the **HD**
  rendition via Facebook GraphQL using the app's signed-in session, falls
  back to the player's direct URL, and saves `facebook-video-<id>.mp4`
  straight to your chosen save folder (**Downloads** by default; change it
  via **View → Thư mục lưu video…**, remembered between runs; downloads
  run silently with no console window). No yt-dlp, no cookies/passwords
  stored. Note: Facebook may change the GraphQL `doc_id` in the future;
  HD fetching may then stop working until `GRAPHQL_DOC_ID` in
  `src-tauri/src/inject.js` is updated.
- **Floating button (bottom-right)**: a single round red button; click
  to expand the labeled child buttons (Back, Reels home, sound,
  Download, Rotate, Fullscreen) vertically; click again or click
  elsewhere to collapse.
- Other shortcuts: ↑/↓ or J/K next/previous video · Space pause/play ·
  M mute · < > playback speed · Ctrl+↑/Ctrl+↓ volume · R reload.
- Links outside Facebook open in your system browser.
- No updater yet (no signing key) — update by downloading a newer build
  from GitHub Releases.

## Disclaimer

VN Reel is only a tool for watching/downloading videos at the user's
request and is not affiliated with Meta. **Users download at their own
responsibility, including copyright and compliance with Facebook's
terms.** Only download videos you have the right to download.

## Build (Windows)

```powershell
npm install
python branding/restore-binaries.py
npx tauri build --bundles nsis
```

Or push to `main` and GitHub Actions builds it (NSIS setup + portable),
tagging from `version` in `src-tauri/tauri.conf.json`.

## When Facebook changes its UI

The UI-hiding logic lives in `src-tauri/src/inject.js` (CSS + selectors).
If the nav bars/side columns reappear, fix the selectors there and rebuild;
the script is defensive, so a missed selector never breaks the page.

Copyright TungTQ — https://so1.asia — MIT license.
Vietnamese README: [README.vi.md](README.vi.md).
