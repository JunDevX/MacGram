use std::path::Path;

use futures_util::StreamExt;
use serde::Deserialize;
use tauri::{AppHandle, Emitter};
use tokio::io::AsyncWriteExt;

use crate::models::{InstallResult, UpdateInfo, UpdateProgress, APP_BUILD, REPO_API, REPO_URL};

const USER_AGENT: &str = "MacGram";

#[derive(Deserialize, Clone)]
struct Asset {
    name: String,
    browser_download_url: String,
    size: u64,
}

#[derive(Deserialize, Clone)]
struct Release {
    tag_name: String,
    name: Option<String>,
    body: Option<String>,
    html_url: String,
    published_at: Option<String>,
    draft: bool,
    assets: Vec<Asset>,
}

fn parse_version(value: &str) -> Vec<u64> {
    value
        .trim_start_matches('v')
        .trim_start_matches('V')
        .split(|ch: char| !ch.is_ascii_digit())
        .filter(|part| !part.is_empty())
        .map(|part| part.parse().unwrap_or(0))
        .collect()
}

fn is_newer(remote: &str, current: &str) -> bool {
    let left = parse_version(remote);
    let right = parse_version(current);
    for index in 0..left.len().max(right.len()) {
        let a = left.get(index).copied().unwrap_or(0);
        let b = right.get(index).copied().unwrap_or(0);
        if a > b {
            return true;
        }
        if a < b {
            return false;
        }
    }
    false
}

async fn fetch_releases() -> Result<Vec<Release>, String> {
    let client = reqwest::Client::builder()
        .user_agent(USER_AGENT)
        .build()
        .map_err(|err| err.to_string())?;
    let response = client
        .get(REPO_API)
        .header("accept", "application/vnd.github+json")
        .send()
        .await
        .map_err(|err| format!("GitHub недоступен: {err}"))?;
    if !response.status().is_success() {
        return Err(format!("GitHub ответил {}", response.status()));
    }
    response
        .json::<Vec<Release>>()
        .await
        .map_err(|err| format!("Не удалось разобрать ответ GitHub: {err}"))
}

fn latest_release(releases: &[Release]) -> Option<&Release> {
    releases.iter().find(|release| !release.draft)
}

fn info_for(release: Option<&Release>) -> UpdateInfo {
    match release {
        Some(release) => UpdateInfo {
            available: is_newer(&release.tag_name, env!("CARGO_PKG_VERSION")),
            version: Some(
                release
                    .tag_name
                    .trim_start_matches('v')
                    .trim_start_matches('V')
                    .to_string(),
            ),
            name: Some(
                release
                    .name
                    .clone()
                    .unwrap_or_else(|| release.tag_name.clone()),
            ),
            notes: release
                .body
                .clone()
                .map(|body| body.chars().take(4000).collect()),
            html_url: Some(release.html_url.clone()),
            published_at: release.published_at.clone(),
        },
        None => UpdateInfo {
            available: false,
            version: None,
            name: None,
            notes: None,
            html_url: None,
            published_at: None,
        },
    }
}

fn pick_asset(release: &Release) -> Option<&Asset> {
    let rules: &[&str] = if cfg!(target_os = "windows") {
        &[".exe"]
    } else if cfg!(target_os = "macos") {
        &[".dmg", ".zip"]
    } else {
        &[".appimage", ".appimage.tar.gz"]
    };
    for rule in rules {
        if let Some(asset) = release
            .assets
            .iter()
            .find(|asset| asset.name.to_lowercase().ends_with(rule))
        {
            return Some(asset);
        }
    }
    None
}

async fn download_asset(app: &AppHandle, asset: &Asset, dest: &Path) -> Result<(), String> {
    let client = reqwest::Client::builder()
        .user_agent(USER_AGENT)
        .build()
        .map_err(|err| err.to_string())?;
    let response = client
        .get(&asset.browser_download_url)
        .send()
        .await
        .map_err(|err| format!("Не удалось скачать обновление: {err}"))?;
    if !response.status().is_success() {
        return Err(format!("Загрузка вернула {}", response.status()));
    }

    let total = response.content_length().unwrap_or(asset.size);
    let mut file = tokio::fs::File::create(dest)
        .await
        .map_err(|err| format!("Не удалось создать файл: {err}"))?;
    let mut stream = response.bytes_stream();
    let mut received: u64 = 0;
    let mut last_percent: u32 = 101;

    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|err| format!("Ошибка загрузки: {err}"))?;
        file.write_all(&chunk)
            .await
            .map_err(|err| format!("Ошибка записи: {err}"))?;
        received += chunk.len() as u64;
        let percent = if total > 0 {
            ((received.saturating_mul(100)) / total).min(100) as u32
        } else {
            0
        };
        if percent != last_percent {
            last_percent = percent;
            let _ = app.emit(
                "update-progress",
                UpdateProgress {
                    received,
                    total,
                    percent,
                },
            );
        }
    }
    file.flush()
        .await
        .map_err(|err| format!("Ошибка записи: {err}"))?;
    Ok(())
}

#[tauri::command]
pub async fn update_check() -> Result<UpdateInfo, String> {
    let releases = fetch_releases().await?;
    Ok(info_for(latest_release(&releases)))
}

#[tauri::command]
pub async fn update_install(app: AppHandle) -> Result<InstallResult, String> {
    let releases = match fetch_releases().await {
        Ok(releases) => releases,
        Err(err) => {
            let _ = open::that(format!("{REPO_URL}/releases"));
            return Ok(InstallResult {
                status: "external".to_string(),
                path: None,
                error: Some(err),
            });
        }
    };

    let Some(release) = latest_release(&releases) else {
        let _ = open::that(format!("{REPO_URL}/releases"));
        return Ok(InstallResult {
            status: "external".to_string(),
            path: None,
            error: None,
        });
    };

    let Some(asset) = pick_asset(release) else {
        let _ = open::that(&release.html_url);
        return Ok(InstallResult {
            status: "external".to_string(),
            path: None,
            error: Some("В релизе нет установщика для этой платформы".to_string()),
        });
    };

    let file_name = Path::new(&asset.name)
        .file_name()
        .map(|name| name.to_string_lossy().to_string())
        .unwrap_or_else(|| asset.name.clone());
    let dest = std::env::temp_dir().join(file_name);

    if let Err(err) = download_asset(&app, asset, &dest).await {
        let _ = open::that(&release.html_url);
        return Ok(InstallResult {
            status: "external".to_string(),
            path: None,
            error: Some(err),
        });
    }

    let path = dest.to_string_lossy().to_string();
    match open::that(&dest) {
        Ok(()) => Ok(InstallResult {
            status: "opened".to_string(),
            path: Some(path),
            error: None,
        }),
        Err(err) => {
            let _ = open::that(&release.html_url);
            Ok(InstallResult {
                status: "external".to_string(),
                path: Some(path),
                error: Some(err.to_string()),
            })
        }
    }
}

pub fn build_label() -> String {
    APP_BUILD.to_string()
}
