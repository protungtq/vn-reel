# VN Reel

A desktop app **only for watching Facebook Reels** — it opens
[facebook.com/reel](https://www.facebook.com/reel/) in a **landscape,
PC-style window** (1280×720 by default), hides Facebook's navigation
bars/side columns, and blocks wandering off to other parts of Facebook.
Not affiliated with Meta.

- Tauri 2 (Rust + system webview), no JS framework.
- Keeps your Facebook login session; remembers window size/position and
  the chosen landscape/portrait shape.
- **Rotate landscape/portrait**: floating ⟳ button (bottom-right), View →
  Xoay ngang/dọc menu, or Ctrl+O — toggles 1280×720 ↔ 480×860 around the
  window center.
- **Fullscreen**: floating ⛶ button, View menu, F or F11; exit with
  Esc/F11. Portrait video is centered on black, never distorted.
- **Back / Reels home**: floating ← and ⌂ buttons, View menu,
  or Alt+← / Alt+Home. Clicking a creator's name/avatar no longer
  jumps to their profile.
- Other shortcuts: ↑/↓ or J/K next/previous video · Space pause/play ·
  M mute · R reload · Ctrl+T always on top.
- Links outside Facebook open in your system browser.
- No updater in this first release (no signing key yet) — update by
  downloading a newer build from GitHub Releases.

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
