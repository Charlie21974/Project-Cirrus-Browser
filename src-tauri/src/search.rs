use serde::{Deserialize, Serialize};
use std::time::Duration;
use tauri::Webview;

#[derive(Deserialize, Serialize)]
pub(crate) struct SearchResult {
    title: String,
    url: String,
    #[serde(default)]
    description: String,
}

#[derive(Deserialize)]
struct WebResults {
    results: Vec<SearchResult>,
}

#[derive(Deserialize)]
struct Response {
    web: Option<WebResults>,
}

#[tauri::command]
pub(crate) async fn search_web(
    caller: Webview,
    query: String,
) -> Result<Option<Vec<SearchResult>>, String> {
    super::browser::require_shell(&caller)?;
    let Ok(key) = std::env::var("BRAVE_SEARCH_API_KEY") else {
        return Ok(None);
    };
    if key.trim().is_empty() {
        return Ok(None);
    }

    let response = reqwest::Client::builder()
        .timeout(Duration::from_secs(12))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|_| "Could not start web search.")?
        .get("https://api.search.brave.com/res/v1/web/search")
        .header("X-Subscription-Token", key.trim())
        .query(&[
            ("q", query.as_str()),
            ("count", "10"),
            ("text_decorations", "false"),
        ])
        .send()
        .await
        .and_then(reqwest::Response::error_for_status)
        .map_err(|_| "Brave Search could not complete this request.")?
        .json::<Response>()
        .await
        .map_err(|_| "Brave Search returned an unreadable response.")?;

    Ok(Some(
        response.web.map(|web| web.results).unwrap_or_default(),
    ))
}
