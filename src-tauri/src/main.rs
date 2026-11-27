#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod models;
mod mtproxy;
#[path = "settings.rs"]
mod store;
mod telegram;
mod updater;

use models::*;
use tauri::{AppHandle, Manager, State};
use telegram::TgState;

fn proxy_key(proxy: Option<&ProxyConfig>) -> String {
    proxy
        .map(|proxy| {
            format!(
                "{}|{}|{}|{}|{}",
                proxy.kind,
                proxy.host,
                proxy.port,
                proxy.username.clone().unwrap_or_default(),
                proxy.password.clone().unwrap_or_default()
            )
        })
        .unwrap_or_default()
}

#[tauri::command]
fn app_info() -> AppInfo {
    AppInfo {
        version: env!("CARGO_PKG_VERSION").to_string(),
        build: APP_BUILD.to_string(),
        platform: std::env::consts::OS.to_string(),
    }
}

#[tauri::command]
fn open_url(url: String) -> Result<bool, String> {
    if !(url.starts_with("https://") || url.starts_with("tg://")) {
        return Ok(false);
    }
    open::that(url).map_err(|err| err.to_string())?;
    Ok(true)
}

#[tauri::command]
fn window_minimize(window: tauri::Window) {
    let _ = window.minimize();
}

#[tauri::command]
fn window_toggle_maximize(window: tauri::Window) {
    let maximized = window.is_maximized().unwrap_or(false);
    let _ = if maximized {
        window.unmaximize()
    } else {
        window.maximize()
    };
}

#[tauri::command]
fn window_close(window: tauri::Window) {
    let _ = window.close();
}

#[tauri::command]
async fn settings_get(state: State<'_, TgState>) -> Result<Settings, String> {
    Ok(state.settings.lock().await.clone())
}

#[tauri::command]
async fn save_settings(
    app: AppHandle,
    state: State<'_, TgState>,
    settings: Settings,
) -> Result<Settings, String> {
    let previous = state.settings.lock().await.clone();
    store::save_settings(&app, &settings)?;

    let reconnect = previous.api_id != settings.api_id
        || previous.api_hash != settings.api_hash
        || proxy_key(previous.proxy.as_ref()) != proxy_key(settings.proxy.as_ref());

    *state.settings.lock().await = settings.clone();
    if reconnect {
        telegram::reset_connection(&state).await;
    }
    Ok(settings)
}

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let handle = app.handle();
            let settings = store::load_settings(handle);
            app.manage(TgState::new(settings));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            app_info,
            open_url,
            window_minimize,
            window_toggle_maximize,
            window_close,
            settings_get,
            save_settings,
            telegram::auth_state,
            telegram::login,
            telegram::submit_code,
            telegram::submit_password,
            telegram::logout,
            telegram::list_chats,
            telegram::list_messages,
            telegram::send_message,
            telegram::mark_read,
            telegram::avatar,
            telegram::media_url,
            telegram::open_media,
            updater::update_check,
            updater::update_install
        ])
        .run(tauri::generate_context!())
        .expect("error while running MacGram");
}
