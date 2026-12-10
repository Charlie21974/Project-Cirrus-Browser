#[tauri::command]
fn open_updates(caller: tauri::Webview) -> Result<(), String> {
    browser::require_shell(&caller)?;
    let opener = if cfg!(windows) {
        "explorer.exe"
    } else {
        "xdg-open"
    };
    std::process::Command::new(opener)
        .arg("https://github.com/Charlie21974/Projcet-Cirrus/releases")
        .spawn()
        .map(|_| ())
        .map_err(|_| "Could not open the Cirrus releases page.".into())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(shield::Shield::default())
        .invoke_handler(tauri::generate_handler![
            browser::tab,
            search::search_web,
            shield::shield_settings,
            shield::shield_count,
            open_updates
        ])
        .run(tauri::generate_context!())
        .expect("error while running Cirrus");
}
mod browser;
mod search;
mod shield;
