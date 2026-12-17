# VN Reel

A desktop app **only for watching Facebook Reels** — it opens
[facebook.com/reel](https://www.facebook.com/reel/) in a **landscape,
PC-style window** (1280×720 by default), hides Facebook's navigation
bars/side columns, and blocks wandering off to other parts of Facebook.
Not affiliated with Meta.

- Tauri 2 (Rust + system webview), no JS framework.
- Keeps your Facebook login session; remembers window size/position, the
  chosen landscape/portrait shape, and every feature toggle.
- **Rotate landscape/portrait**: floating ⟳ button (bottom-right), View →
  Xoay ngang/dọc menu, or Ctrl+O — toggles 1280×720 ↔ 420×840 around the
  window center. Portrait can be narrowed to 320px, phone-style.
- **Fullscreen**: floating ⛶ button, View menu, F or F11; exit with
  Esc/F11. Portrait video fills the screen height, centered on black,
  never stretched or distorted.
- **Back / Reels home**: floating ← and ⌂ buttons, View menu,
  or Alt+← / Alt+Home. Clicking a creator's name/avatar no longer
  jumps to their profile.
- **Always on top** (View menu, Ctrl+T): pins the app above other windows.
- **Comments**: click a video's comment icon to open the comment panel.
- **Hide video description** (View menu, Ctrl+D): hides creator
  name/caption/hashtags for a clean screen.
- **Auto next video** (View menu, Ctrl+Shift+N): scrolls to the next
  video when the current one finishes.
- **Download current video**: floating ⬇ button, View menu, or Ctrl+S.
  Downloads to your **Downloads** folder via
  [yt-dlp](https://github.com/yt-dlp/yt-dlp) (fetched once into the app
  data folder on first use; no cookies/passwords stored). Public videos
  only; login-gated videos may fail.
- Other shortcuts: ↑/↓ or J/K next/previous video · Space pause/play ·
  M mute · R reload.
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
