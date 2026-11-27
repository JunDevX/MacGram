use std::fs;
use std::path::PathBuf;

use tauri::{AppHandle, Manager};

use crate::models::Settings;

pub fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|err| format!("Не удалось определить папку данных: {err}"))?;
    fs::create_dir_all(&dir).map_err(|err| format!("Не удалось создать папку данных: {err}"))?;
    Ok(dir)
}

pub fn media_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = data_dir(app)?.join("media");
    fs::create_dir_all(&dir).map_err(|err| format!("Не удалось создать папку медиа: {err}"))?;
    Ok(dir)
}

pub fn load_settings(app: &AppHandle) -> Settings {
    let path = match data_dir(app) {
        Ok(dir) => dir.join("settings.json"),
        Err(_) => return Settings::default(),
    };
    match fs::read_to_string(path) {
        Ok(raw) => serde_json::from_str(&raw).unwrap_or_default(),
        Err(_) => Settings::default(),
    }
}

pub fn save_settings(app: &AppHandle, settings: &Settings) -> Result<(), String> {
    let path = data_dir(app)?.join("settings.json");
    let raw = serde_json::to_string_pretty(settings).map_err(|err| err.to_string())?;
    fs::write(path, raw).map_err(|err| format!("Не удалось сохранить настройки: {err}"))
}
