use serde::Deserialize;
use std::sync::{
    atomic::{AtomicU32, Ordering},
    Arc, RwLock,
};
use tauri::{State, Webview};

#[derive(Deserialize)]
pub(crate) struct Rules {
    enabled: bool,
    exceptions: Vec<String>,
}

#[derive(Clone, Default)]
pub(crate) struct Shield {
    rules: Arc<RwLock<Rules>>,
    blocked: Arc<AtomicU32>,
}

impl Default for Rules {
    fn default() -> Self {
        Self {
            enabled: true,
            exceptions: Vec::new(),
        }
    }
}

#[tauri::command]
pub(crate) fn shield_settings(
    caller: Webview,
    state: State<'_, Shield>,
    rules: Rules,
) -> Result<bool, String> {
    super::browser::require_shell(&caller)?;
    *state
        .rules
        .write()
        .map_err(|_| "Could not update protection settings.")? = rules;
    Ok(cfg!(windows))
}

#[tauri::command]
pub(crate) fn shield_count(caller: Webview, state: State<'_, Shield>) -> Result<u32, String> {
    super::browser::require_shell(&caller)?;
    Ok(state.blocked.load(Ordering::Relaxed))
}

#[cfg(windows)]
pub(crate) fn protect(page: &Webview, url: tauri::Url, shield: Shield) -> tauri::Result<()> {
    use tauri::Url;
    use webview2_com::{
        CoTaskMemPWSTR, Microsoft::Web::WebView2::Win32::*, WebResourceRequestedEventHandler,
    };
    use windows_core::{w, Interface, PWSTR};

    // Narrow filters keep unrelated requests off the host UI thread.
    const HOSTS: &[&str] = &[
        "adnxs.com",
        "adsrvr.org",
        "advertising.com",
        "criteo.com",
        "doubleclick.net",
        "googleadservices.com",
        "googlesyndication.com",
        "scorecardresearch.com",
        "hotjar.com",
        "segment.io",
        "analytics.google.com",
        "google-analytics.com",
        "taboola.com",
    ];

    fn matches_domain(host: &str, domain: &str) -> bool {
        host == domain
            || host
                .strip_suffix(domain)
                .is_some_and(|prefix| prefix.ends_with('.'))
    }

    let page_error = page.clone();
    page.with_webview(move |platform| {
        // All WebView2 interfaces are accessed on the controller's UI thread.
        let result = unsafe {
            (|| -> windows_core::Result<()> {
                let core = platform.controller().CoreWebView2()?;
                let environment = platform.environment();
                let modern = core.cast::<ICoreWebView2_22>().ok();
                for host in HOSTS {
                    for pattern in [format!("*://{host}/*"), format!("*://*.{host}/*")] {
                        let filter = CoTaskMemPWSTR::from(pattern.as_str());
                        if let Some(modern) = &modern {
                            modern.AddWebResourceRequestedFilterWithRequestSourceKinds(
                                *filter.as_ref().as_pcwstr(),
                                COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL,
                                COREWEBVIEW2_WEB_RESOURCE_REQUEST_SOURCE_KINDS_ALL,
                            )?;
                        } else {
                            core.AddWebResourceRequestedFilter(
                                *filter.as_ref().as_pcwstr(),
                                COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL,
                            )?;
                        }
                    }
                }
                let handler =
                    WebResourceRequestedEventHandler::create(Box::new(move |sender, args| {
                        let (Some(sender), Some(args)) = (sender, args) else {
                            return Ok(());
                        };
                        let mut context = COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL;
                        args.ResourceContext(&mut context)?;
                        if context == COREWEBVIEW2_WEB_RESOURCE_CONTEXT_DOCUMENT {
                            return Ok(());
                        }
                        let mut source = PWSTR::null();
                        sender.Source(&mut source)?;
                        let source = CoTaskMemPWSTR::from(source);
                        let mut request = PWSTR::null();
                        args.Request()?.Uri(&mut request)?;
                        let request = CoTaskMemPWSTR::from(request);
                        let (Ok(source), Ok(request)) = (
                            Url::parse(&source.to_string()),
                            Url::parse(&request.to_string()),
                        ) else {
                            return Ok(());
                        };
                        let (Some(site), Some(host)) = (source.host_str(), request.host_str())
                        else {
                            return Ok(());
                        };
                        let Ok(rules) = shield.rules.read() else {
                            return Ok(());
                        };
                        if !rules.enabled
                            || rules.exceptions.iter().any(|entry| site == entry)
                            || !HOSTS.iter().any(|domain| {
                                matches_domain(host, domain) && !matches_domain(site, domain)
                            })
                        {
                            return Ok(());
                        }
                        drop(rules);
                        let response = environment.CreateWebResourceResponse(
                            None,
                            204,
                            w!("No Content"),
                            w!("Cache-Control: no-store"),
                        )?;
                        args.SetResponse(&response)?;
                        shield.blocked.fetch_add(1, Ordering::Relaxed);
                        Ok(())
                    }));
                core.add_WebResourceRequested(&handler, &mut 0)?;
                Ok(())
            })()
        };
        if let Err(error) = result {
            use tauri::Emitter;
            let _ = page_error.emit_to("main", "cirrus-shield-error", error.to_string());
        }
        let _ = page_error.navigate(url);
    })
}

#[cfg(not(windows))]
pub(crate) fn protect(page: &Webview, url: tauri::Url, _: Shield) -> tauri::Result<()> {
    page.navigate(url)
}
