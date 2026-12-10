# Cirrus

Cirrus is a quiet, elegant browser shell built with Rust, Tauri 2, and WebView2 on Windows. The visual direction is inspired by Safari: content-first, calm, compact, and intentionally low-noise.

## Why WebView2 first?

Tauri 2 uses its Wry runtime; on Windows that means Microsoft Edge WebView2, which is Chromium-based and already present on Windows 11. Tauri's CEF runtime is not available in Tauri 2, so CEF would mean maintaining a separate direct CEF integration or moving to a future Tauri runtime line. WebView2 gives Cirrus the smallest and fastest first milestone while keeping the UI and Rust architecture ready for that decision later.

## Current milestone

- Tauri 2 desktop shell with a custom frameless window
- Rust backend under `src-tauri/`
- Safari-inspired tab strip, toolbar, and new-tab surface
- Address bar with URL-or-search resolution
- Remote content loaded in a child WebView2 view

## Prerequisites

- Rust stable with the MSVC toolchain
- Visual Studio Build Tools with **Desktop development with C++** and a Windows SDK
- Node.js and pnpm
- WebView2 Runtime; Windows 11 includes it, and Tauri's installer can bootstrap it on older Windows versions

## Run it

```powershell
pnpm install
pnpm tauri dev
```

Build an installer:

```powershell
pnpm tauri build
```

The first successful run should open Cirrus with a calm new-tab surface. Enter a URL or search phrase in the address bar to create the content WebView2 view.

## Structure

- `src/` — Cirrus chrome and browser-facing UI
- `src-tauri/` — Tauri 2 Rust shell and permissions
- `src-tauri/capabilities/` — explicit WebView permissions
- `docs/roadmap.md` — product and engine milestones
