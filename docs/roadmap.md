# Cirrus roadmap

## 0.1 — Tauri 2 + WebView2 foundation

- [x] Tauri 2 desktop shell
- [x] Windows WebView2 runtime through Tauri's Wry backend
- [x] Custom frameless browser chrome
- [x] Address/search field
- [x] First child webview for remote content

## 0.2 — Real browser controls

- [ ] Navigation history wired to WebView2
- [ ] Page title and URL events
- [ ] New-window and popup routing
- [ ] Tab model and keyboard shortcuts
- [ ] Local new-tab page

## 0.3 — Quiet by default

- [ ] Profile directory and session restore
- [ ] Downloads and permission prompts
- [ ] Private window mode
- [ ] Basic tracker and popup controls
- [ ] Crash-safe state persistence

## Engine decision

Tauri 2 uses Wry, which maps to WebView2 on Windows. CEF is not a Tauri 2 runtime; Tauri's CEF runtime is part of the Tauri 3 alpha line. If Cirrus later needs a pinned Chromium version, CEF DevTools Protocol access, or identical rendering across machines, we can evaluate a separate CEF build or a future Tauri runtime upgrade.
