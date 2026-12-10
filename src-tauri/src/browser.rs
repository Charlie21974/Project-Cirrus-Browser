use serde::Deserialize;
use tauri::{
    webview::{DownloadEvent, NewWindowResponse, WebviewBuilder},
    Emitter, LogicalPosition, LogicalSize, Manager, Url, Webview, WebviewUrl,
};

pub(crate) fn require_shell(view: &Webview) -> Result<(), String> {
    if view.label() != "main" {
        return Err("Only the Cirrus toolbar can use browser commands.".into());
    }
    Ok(())
}

fn website(url: &Url) -> bool {
    matches!(url.scheme(), "http" | "https")
        && url.has_host()
        && url.host_str() != Some("tauri.localhost")
        && !(matches!(url.host_str(), Some("127.0.0.1" | "localhost")) && url.port() == Some(1420))
}

#[derive(Deserialize)]
pub(crate) struct Bounds {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

#[derive(Deserialize)]
#[serde(tag = "action", rename_all = "snake_case")]
pub(crate) enum Action {
    Navigate { url: String, bounds: Bounds },
    Show { bounds: Bounds },
    Hide,
    Close,
    Back,
    Forward,
    Reload,
    Zoom { scale: f64 },
    Location,
}

#[tauri::command]
pub(crate) async fn tab(
    caller: Webview,
    id: u32,
    action: Action,
) -> Result<Option<String>, String> {
    require_shell(&caller)?;
    let label = format!("page-{id}");
    let page = caller.app_handle().get_webview(&label);
    let error = |e: tauri::Error| e.to_string();
    if let Action::Navigate { url, bounds } = action {
        let url = Url::parse(&url).map_err(|e| e.to_string())?;
        if !website(&url) {
            return Err("Enter an HTTP or HTTPS website address.".into());
        }
        if let Some(page) = page {
            page.navigate(url).map_err(error)?;
            show(&page, bounds)?;
        } else {
            let builder =
                WebviewBuilder::new(label, WebviewUrl::External("about:blank".parse().unwrap()))
                    .incognito(true)
                    .on_navigation(website)
                    .on_new_window(|_, _| NewWindowResponse::Deny)
                    .on_download(|page, event| {
                        if let DownloadEvent::Finished { success, .. } = event {
                            let _ = page.emit_to("main", "cirrus-download-finished", success);
                        }
                        true
                    });
            let page = caller
                .window()
                .add_child(
                    builder,
                    LogicalPosition::new(bounds.x, bounds.y),
                    LogicalSize::new(bounds.width, bounds.height),
                )
                .map_err(error)?;
            super::shield::protect(
                &page,
                url,
                caller.state::<super::shield::Shield>().inner().clone(),
            )
            .map_err(error)?;
        }
        return Ok(None);
    }
    let Some(page) = page else { return Ok(None) };
    match action {
        Action::Show { bounds } => show(&page, bounds)?,
        Action::Hide => {
            page.hide().map_err(error)?;
            set_memory_target(&page, true);
        }
        Action::Close => page.close().map_err(error)?,
        Action::Back => traverse(&page, false)?,
        Action::Forward => traverse(&page, true)?,
        Action::Reload => page.reload().map_err(error)?,
        Action::Zoom { scale } => page.set_zoom(scale.clamp(0.75, 1.5)).map_err(error)?,
        Action::Location => return page.url().map(|url| Some(url.to_string())).map_err(error),
        Action::Navigate { .. } => unreachable!(),
    }
    Ok(None)
}

#[cfg(windows)]
fn traverse(page: &Webview, forward: bool) -> Result<(), String> {
    page.with_webview(move |platform| {
        // The controller is used on its owning UI thread by with_webview.
        unsafe {
            if let Ok(core) = platform.controller().CoreWebView2() {
                let _ = if forward {
                    core.GoForward()
                } else {
                    core.GoBack()
                };
            }
        }
    })
    .map_err(|e| e.to_string())
}

#[cfg(not(windows))]
fn traverse(page: &Webview, forward: bool) -> Result<(), String> {
    page.eval(if forward {
        "history.forward()"
    } else {
        "history.back()"
    })
    .map_err(|e| e.to_string())
}

fn show(page: &Webview, bounds: Bounds) -> Result<(), String> {
    page.set_position(LogicalPosition::new(bounds.x, bounds.y))
        .and_then(|_| page.set_size(LogicalSize::new(bounds.width, bounds.height)))
        .and_then(|_| page.show())
        .map_err(|e| e.to_string())?;
    set_memory_target(page, false);
    Ok(())
}

#[cfg(windows)]
fn set_memory_target(page: &Webview, low: bool) {
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
    };
    use windows_core::Interface;

    let target = if low {
        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
    } else {
        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
    };
    let _ = page.with_webview(move |platform| unsafe {
        if let Ok(core) = platform.controller().CoreWebView2() {
            if let Ok(view) = core.cast::<ICoreWebView2_19>() {
                let _ = view.SetMemoryUsageTargetLevel(target);
            }
        }
    });
}

#[cfg(not(windows))]
fn set_memory_target(_: &Webview, _: bool) {}
