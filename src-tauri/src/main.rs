#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod models;
mod mtproxy;
#[path = "settings.rs"]
mod store;
mod telegram;
mod updater;

use models::*;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent};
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

fn find_proxy_link<I: IntoIterator<Item = String>>(args: I) -> Option<String> {
    args.into_iter()
        .find(|arg| arg.starts_with("tg://proxy?") || arg.starts_with("https://t.me/proxy?"))
}

#[cfg(windows)]
fn register_url_scheme() {
    use std::os::windows::process::CommandExt;
    use std::process::Command;

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    fn reg(args: &[&str]) {
        let _ = Command::new("reg")
            .args(args)
            .creation_flags(CREATE_NO_WINDOW)
            .status();
    }

    let Ok(exe_path) = std::env::current_exe() else {
        return;
    };
    let exe = exe_path.display().to_string();
    let icon = format!("{exe},0");
    let open = format!("\"{exe}\" \"%1\"");

    // обработчик протокола tg://
    reg(&[
        "add",
        r"HKCU\Software\Classes\tg",
        "/ve",
        "/d",
        "URL:Telegram Link",
        "/f",
    ]);
    reg(&[
        "add",
        r"HKCU\Software\Classes\tg",
        "/v",
        "URL Protocol",
        "/d",
        "",
        "/f",
    ]);
    reg(&[
        "add",
        r"HKCU\Software\Classes\tg\DefaultIcon",
        "/ve",
        "/d",
        &icon,
        "/f",
    ]);
    reg(&[
        "add",
        r"HKCU\Software\Classes\tg\shell\open\command",
        "/ve",
        "/d",
        &open,
        "/f",
    ]);

    // именованный ProgId, чтобы приложение показывалось в «Открыть с помощью»
    reg(&[
        "add",
        r"HKCU\Software\Classes\MacGram.tg",
        "/ve",
        "/d",
        "URL:Telegram Link",
        "/f",
    ]);
    reg(&[
        "add",
        r"HKCU\Software\Classes\MacGram.tg",
        "/v",
        "URL Protocol",
        "/d",
        "",
        "/f",
    ]);
    reg(&[
        "add",
        r"HKCU\Software\Classes\MacGram.tg\DefaultIcon",
        "/ve",
        "/d",
        &icon,
        "/f",
    ]);
    reg(&[
        "add",
        r"HKCU\Software\Classes\MacGram.tg\shell\open\command",
        "/ve",
        "/d",
        &open,
        "/f",
    ]);

    // запись приложения для списка «Открыть с помощью»
    reg(&[
        "add",
        r"HKCU\Software\Classes\Applications\macgram.exe",
        "/v",
        "FriendlyAppName",
        "/d",
        "MacGram",
        "/f",
    ]);
    reg(&[
        "add",
        r"HKCU\Software\Classes\Applications\macgram.exe\shell\open\command",
        "/ve",
        "/d",
        &open,
        "/f",
    ]);
    reg(&[
        "add",
        r"HKCU\Software\Classes\tg\OpenWithProgids",
        "/v",
        "MacGram.tg",
        "/t",
        "REG_NONE",
        "/f",
    ]);
    reg(&[
        "add",
        r"HKCU\Software\Classes\tg\OpenWithProgids",
        "/v",
        "Applications\\macgram.exe",
        "/t",
        "REG_NONE",
        "/f",
    ]);

    // Capabilities: приложение видно в «Приложениях по умолчанию»
    reg(&[
        "add",
        r"HKCU\Software\MacGram\Capabilities",
        "/v",
        "ApplicationName",
        "/d",
        "MacGram",
        "/f",
    ]);
    reg(&[
        "add",
        r"HKCU\Software\MacGram\Capabilities",
        "/v",
        "ApplicationIcon",
        "/d",
        &icon,
        "/f",
    ]);
    reg(&[
        "add",
        r"HKCU\Software\MacGram\Capabilities\URLAssociations",
        "/v",
        "tg",
        "/d",
        "MacGram.tg",
        "/f",
    ]);
    reg(&[
        "add",
        r"HKCU\Software\RegisteredApplications",
        "/v",
        "MacGram",
        "/d",
        r"Software\MacGram\Capabilities",
        "/f",
    ]);
}

#[cfg(not(windows))]
fn register_url_scheme() {}

#[tauri::command]
async fn take_proxy_link(state: State<'_, TgState>) -> Result<Option<String>, String> {
    let mut slot = state.pending_proxy.lock().map_err(|err| err.to_string())?;
    Ok(slot.take())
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
fn open_miniapp(app: AppHandle, url: String, title: Option<String>) -> Result<bool, String> {
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Ok(false);
    }
    let target = url.parse::<tauri::Url>().map_err(|err| err.to_string())?;
    let label = format!(
        "miniapp-{}",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|value| value.as_millis())
            .unwrap_or(0)
    );
    let window = tauri::WebviewWindowBuilder::new(&app, label, tauri::WebviewUrl::External(target))
        .title(title.unwrap_or_else(|| "Mini App".to_string()))
        .inner_size(440.0, 760.0)
        .min_inner_size(360.0, 520.0)
        .build()
        .map_err(|err| err.to_string())?;
    let _ = window.set_focus();
    Ok(true)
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
    let _ = window.hide();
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
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            if let Some(link) = find_proxy_link(argv) {
                if let Some(state) = app.try_state::<TgState>() {
                    if let Ok(mut slot) = state.pending_proxy.lock() {
                        *slot = Some(link.clone());
                    }
                }
                let _ = app.emit("proxy-link", link);
            }
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            register_url_scheme();
            let handle = app.handle();
            let settings = store::load_settings(handle);
            app.manage(TgState::new(settings));
            if let Some(link) = find_proxy_link(std::env::args().skip(1)) {
                if let Some(state) = app.try_state::<TgState>() {
                    if let Ok(mut slot) = state.pending_proxy.lock() {
                        *slot = Some(link);
                    }
                }
            }

            let show = MenuItem::with_id(app, "show", "Открыть MacGram", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Выход", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &quit])?;
            let mut tray = TrayIconBuilder::new()
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.unminimize();
                            let _ = window.show();
                            let _ = window.set_focus();
                        }
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.unminimize();
                            let _ = window.show();
                            let _ = window.set_focus();
                        }
                    }
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let _ = window.hide();
                api.prevent_close();
            }
        })
        .invoke_handler(tauri::generate_handler![
            app_info,
            open_url,
            open_miniapp,
            window_minimize,
            window_toggle_maximize,
            window_close,
            settings_get,
            save_settings,
            take_proxy_link,
            telegram::auth_state,
            telegram::login,
            telegram::submit_code,
            telegram::submit_password,
            telegram::logout,
            telegram::list_chats,
            telegram::list_archived,
            telegram::archive_chat,
            telegram::list_folders,
            telegram::list_messages,
            telegram::send_message,
            telegram::edit_message,
            telegram::delete_message,
            telegram::forward_message,
            telegram::pin_message,
            telegram::send_typing,
            telegram::send_media,
            telegram::mark_read,
            telegram::avatar,
            telegram::media_url,
            telegram::gift_media,
            telegram::open_media,
            telegram::click_button,
            telegram::peer_info,
            telegram::resolve_peer,
            telegram::sticker_packs,
            telegram::send_reaction,
            updater::update_check,
            updater::update_install
        ])
        .run(tauri::generate_context!())
        .expect("error while running MacGram");
}
