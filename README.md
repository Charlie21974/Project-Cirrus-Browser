# Cirrus

Cirrus is a quiet, elegant browser shell built with Rust, Tauri 2, and WebView2 on Windows. The visual direction is inspired by Safari: content-first, calm, compact, and intentionally low-noise.

## Why WebView2 first?

Tauri 2 uses its Wry runtime; on Windows that means Microsoft Edge WebView2, which is Chromium-based and already present on Windows 11. Tauri's CEF runtime is not available in Tauri 2, so CEF would mean maintaining a separate direct CEF integration or moving to a future Tauri runtime line. WebView2 gives Cirrus the smallest and fastest first milestone while keeping the UI and Rust architecture ready for that decision later.

## Current milestone

- Tauri 2 desktop shell with a custom frameless window
- Rust backend under `src-tauri/`
- Warm white toolbar, bookmarks on the new tab page, and a right sidebar with independent tabs
- Back, forward, reload, and a combined address and search bar
- Private website sessions, local bookmarks, and optional local browsing history
- Cirrus Search for local results and Brave Search for web results

## Prerequisites

- Rust stable with the MSVC toolchain
- Visual Studio Build Tools with **Desktop development with C++** and a Windows SDK
- Node.js and pnpm
- WebView2 Runtime; Windows 11 includes it, and Tauri's installer can bootstrap it on older Windows versions

## Run it

Open the Windows setup executable and launch Cirrus from the Start menu. Setup installs Cirrus for the current Windows user. The development commands below are for editing the project.

Settings → Updates shows your installed version and opens the private GitHub releases page in your default browser. Sign into an account with access to the repository to see releases. Run the newer setup executable over the existing installation to update Cirrus. Keep the existing installation when setup offers that choice.

```powershell
pnpm install
pnpm tauri dev
```

Build the Windows setup executable:

```powershell
pnpm tauri build
```

Find it in `src-tauri/target/release/bundle/nsis/`. The installer can download WebView2 if the runtime is missing.

Open Settings to pick White, Warm White, or Dark. The toolbar's sidebar button hides or shows the tabs. Cirrus saves both preferences locally. WebView2 manages GPU acceleration.

Settings also controls the sidebar position and width, toolbar density, accent, page zoom, and new-tab branding. Under Tabs, you can reopen a recently closed page, duplicate the current page, or unload inactive pages while keeping their addresses. Unloaded pages reload when selected.

On Windows, Cirrus blocks requests to a small built-in list of common third-party ad and tracker domains. Settings shows the session count and lets you allow requests on a specific site. Reload after changing a site's exception. Linux does not use this WebView2 blocker.

Enter a URL to open a page or press Enter on a query to open Cirrus Search. To display Brave web results inside Cirrus Search, set `BRAVE_SEARCH_API_KEY` in the environment that starts Cirrus. Without a key, Cirrus opens Brave in a separate tab. Bookmarks and history matches stay in Cirrus Search and never go to Brave. Turn off Brave web results in Settings to keep searches local. Cirrus does not send address bar text while you type.

## Chromebook

Cirrus targets Debian 12 or later inside the ChromeOS Linux development environment. The Chromebook build uses WebKitGTK. The **Chromebook packages** workflow builds separate `amd64` and `arm64` packages. Run `dpkg --print-architecture` in the Chromebook Linux terminal to choose the right package.

Extract the workflow artifact, then open its `.deb` file from the ChromeOS Files app and select **Install with Linux**. Once installed, open Cirrus from the app launcher. On a Debian build machine with the dependencies listed in the workflow, run `pnpm install --frozen-lockfile` followed by `pnpm tauri build --bundles deb -- --locked`.

## Project structure

- `src/` — Cirrus chrome and browser-facing UI
- `src-tauri/` — Tauri 2 Rust shell and permissions
- `src-tauri/capabilities/` — explicit WebView permissions
- `docs/roadmap.md` — product and engine milestones
