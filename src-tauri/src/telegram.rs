use std::collections::HashMap;
use std::sync::Arc;
use std::time::Duration;

use grammers_client::client::{LoginToken, PasswordToken};
use grammers_client::media::Media;
use grammers_client::message::{InputMessage, InputReactions, Message};
use grammers_client::peer::{Peer, User};
use grammers_client::update::Update;
use grammers_client::{Client, SignInError};
use grammers_mtsender::{ConnectionParams, SenderPool, UpdatesConfiguration};
use grammers_session::storages::SqliteSession;
use grammers_session::types::{ChannelKind, PeerAuth, PeerId, PeerKind, PeerRef};
use grammers_tl_types as tl;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_notification::NotificationExt;
use tokio::sync::Mutex;
use tokio::task::JoinHandle;

use crate::models::*;
use crate::store::{data_dir, load_settings, media_dir, save_settings};

#[derive(Default)]
pub struct Inner {
    client: Option<Client>,
    session: Option<Arc<SqliteSession>>,
    updates_task: Option<JoinHandle<()>>,
    login_token: Option<LoginToken>,
    password_token: Option<PasswordToken>,
    phone: String,
    profile: Option<Profile>,
    error: Option<String>,
}

pub struct TgState {
    pub inner: Mutex<Inner>,
    pub settings: Mutex<Settings>,
    pub peers: Mutex<HashMap<i64, PeerRef>>,
    pub contacts: Mutex<HashMap<i64, Peer>>,
    pub connect_lock: Mutex<()>,
    pub pending_proxy: std::sync::Mutex<Option<String>>,
}

impl TgState {
    pub fn new(settings: Settings) -> Self {
        Self {
            inner: Mutex::new(Inner::default()),
            settings: Mutex::new(settings),
            peers: Mutex::new(HashMap::new()),
            contacts: Mutex::new(HashMap::new()),
            connect_lock: Mutex::new(()),
            pending_proxy: std::sync::Mutex::new(None),
        }
    }
}

fn friendly(text: String) -> String {
    if text.contains("FLOOD_WAIT_") {
        "Слишком много попыток. Подождите немного и повторите.".to_string()
    } else if text.contains("PHONE_NUMBER_INVALID") {
        "Неверный номер телефона".to_string()
    } else if text.contains("PHONE_CODE_INVALID") {
        "Неверный код подтверждения".to_string()
    } else if text.contains("PHONE_CODE_EXPIRED") {
        "Код истёк, запросите новый".to_string()
    } else if text.contains("AUTH_KEY_UNREGISTERED") || text.contains("SESSION_REVOKED") {
        "Сессия истекла, войдите заново".to_string()
    } else if text.contains("PASSWORD_HASH_INVALID") {
        "Неверный пароль".to_string()
    } else {
        text
    }
}

fn normalize_phone(raw: &str) -> String {
    let chars: String = raw
        .chars()
        .filter(|c| c.is_ascii_digit() || *c == '+')
        .collect();
    if chars.starts_with('+') {
        chars
    } else {
        format!("+{chars}")
    }
}

fn encode_userinfo(value: &str) -> String {
    let mut out = String::new();
    for byte in value.as_bytes() {
        let ch = *byte as char;
        if ch.is_ascii_alphanumeric() || matches!(ch, '-' | '_' | '.' | '~') {
            out.push(ch);
        } else {
            out.push_str(&format!("%{byte:02X}"));
        }
    }
    out
}

fn auth_state_inner(inner: &Inner) -> AuthState {
    if let Some(profile) = &inner.profile {
        return AuthState {
            status: "ready".to_string(),
            profile: Some(profile.clone()),
            error: inner.error.clone(),
            hint: None,
        };
    }
    if inner.password_token.is_some() {
        return AuthState {
            status: "password".to_string(),
            profile: None,
            error: inner.error.clone(),
            hint: None,
        };
    }
    if inner.login_token.is_some() {
        return AuthState {
            status: "code".to_string(),
            profile: None,
            error: inner.error.clone(),
            hint: Some(inner.phone.clone()),
        };
    }
    if let Some(error) = &inner.error {
        return AuthState {
            status: "error".to_string(),
            profile: None,
            error: Some(error.clone()),
            hint: None,
        };
    }
    AuthState {
        status: "idle".to_string(),
        profile: None,
        error: None,
        hint: None,
    }
}

async fn ensure_connected(app: &AppHandle, state: &TgState) -> Result<Client, String> {
    let _connect_guard = state.connect_lock.lock().await;
    if let Some(client) = state.inner.lock().await.client.clone() {
        return Ok(client);
    }

    let settings = state.settings.lock().await.clone();
    let dir = data_dir(app)?;
    let session = SqliteSession::open(dir.join("macgram.session"))
        .await
        .map_err(|err| format!("Не удалось открыть сессию: {err}"))?;
    let session = Arc::new(session);

    let mut params = ConnectionParams::default();
    params.device_model = "MacGram Desktop".to_string();
    params.system_version = "1.0".to_string();
    params.app_version = APP_BUILD.to_string();
    params.lang_code = "ru".to_string();
    params.system_lang_code = "ru".to_string();
    if let Some(proxy) = &settings.proxy {
        if !proxy.host.trim().is_empty() {
            if proxy.kind == "mtproxy" {
                let secret = proxy.secret.clone().unwrap_or_default();
                let local = crate::mtproxy::start(proxy.host.trim(), proxy.port, &secret).await?;
                params.proxy_url = Some(format!("socks5://127.0.0.1:{local}"));
                params.transport = Box::new(
                    || -> Box<dyn grammers_mtproto::transport::Transport + Send> {
                        Box::new(crate::mtproxy::MtProxyTransport::new())
                    },
                );
            } else {
                let auth = match (proxy.username.as_deref(), proxy.password.as_deref()) {
                    (Some(user), Some(pass)) if !user.is_empty() => {
                        format!("{}:{}@", encode_userinfo(user), encode_userinfo(pass))
                    }
                    _ => String::new(),
                };
                params.proxy_url = Some(format!(
                    "socks5://{auth}{}:{}",
                    proxy.host.trim(),
                    proxy.port
                ));
            }
        }
    }

    let SenderPool {
        runner,
        handle,
        updates,
    } = SenderPool::with_configuration(Arc::clone(&session), settings.api_id.max(1), params);
    let client = Client::new(handle);
    tokio::spawn(async move {
        let _ = runner.run().await;
    });

    let app_handle = app.clone();
    let update_client = client.clone();
    let task = tokio::spawn(async move {
        let Ok(mut stream) = update_client
            .stream_updates(updates, UpdatesConfiguration { catch_up: true })
            .await
        else {
            return;
        };
        loop {
            match stream.next().await {
                Ok(Update::NewMessage(message)) => {
                    let item = message_to_item(&message);
                    notify_new_message(&app_handle, &message);
                    let _ = app_handle.emit("tg-message", item);
                }
                Ok(Update::Raw(event)) => {
                    let receipt = match &event.raw {
                        tl::enums::Update::ReadHistoryOutbox(update) => {
                            Some((raw_peer_id(&update.peer), update.max_id))
                        }
                        tl::enums::Update::ReadChannelOutbox(update) => {
                            Some((-update.channel_id - 1_000_000_000_000, update.max_id))
                        }
                        _ => None,
                    };
                    if let Some((peer_id, max_id)) = receipt {
                        let _ = app_handle.emit(
                            "tg-read",
                            ReadReceipt {
                                peer_id: peer_id.to_string(),
                                max_id,
                            },
                        );
                    }
                }
                Ok(_) => {}
                Err(err) => {
                    let offline = err.to_string().contains("request error")
                        || err.to_string().contains("connection")
                        || err.to_string().contains("Io");
                    if offline {
                        let _ = app_handle.emit("tg-status", "offline");
                    }
                    break;
                }
            }
        }
    });

    let mut inner = state.inner.lock().await;
    inner.client = Some(client.clone());
    inner.session = Some(session);
    inner.updates_task = Some(task);
    Ok(client)
}

pub async fn reset_connection(state: &TgState) {
    let _connect_guard = state.connect_lock.lock().await;
    let mut inner = state.inner.lock().await;
    if let Some(task) = inner.updates_task.take() {
        task.abort();
    }
    inner.client = None;
    inner.session = None;
    inner.login_token = None;
    inner.password_token = None;
    inner.error = None;
}

#[tauri::command]
pub async fn auth_state(app: AppHandle, state: State<'_, TgState>) -> Result<AuthState, String> {
    let client = match ensure_connected(&app, &state).await {
        Ok(client) => client,
        Err(err) => {
            let mut inner = state.inner.lock().await;
            inner.error = Some(err);
            return Ok(auth_state_inner(&inner));
        }
    };

    let outcome: Result<Option<Profile>, String> =
        match tokio::time::timeout(Duration::from_secs(40), client.is_authorized()).await {
            Ok(Ok(true)) => client
                .get_me()
                .await
                .map(|user| Some(profile_from_user(&user)))
                .map_err(|err| friendly(err.to_string())),
            Ok(Ok(false)) => Ok(None),
            Ok(Err(err)) => Err(friendly(err.to_string())),
            Err(_) => Err("Тайм-аут подключения к Telegram".to_string()),
        };

    let mut inner = state.inner.lock().await;
    match outcome {
        Ok(Some(profile)) => {
            inner.profile = Some(profile);
            inner.error = None;
        }
        Ok(None) => {
            inner.profile = None;
            inner.error = None;
        }
        Err(err) => inner.error = Some(err),
    }

    Ok(auth_state_inner(&inner))
}

#[tauri::command]
pub async fn login(
    app: AppHandle,
    state: State<'_, TgState>,
    phone: String,
    api_id: i32,
    api_hash: String,
) -> Result<AuthState, String> {
    let credentials_changed = {
        let mut settings = state.settings.lock().await;
        let changed = settings.api_id != api_id || settings.api_hash != api_hash;
        settings.api_id = api_id;
        settings.api_hash = api_hash.clone();
        save_settings(&app, &settings)?;
        changed
    };
    if credentials_changed {
        reset_connection(&state).await;
    }

    let client = ensure_connected(&app, &state).await?;
    let normalized = normalize_phone(&phone);
    let mut inner = state.inner.lock().await;
    if normalized.trim_matches('+').is_empty() {
        inner.error = Some("Введите номер телефона".to_string());
        return Ok(auth_state_inner(&inner));
    }

    match client.request_login_code(&normalized, &api_hash).await {
        Ok(token) => {
            inner.login_token = Some(token);
            inner.password_token = None;
            inner.phone = normalized;
            inner.profile = None;
            inner.error = None;
        }
        Err(err) => inner.error = Some(friendly(err.to_string())),
    }

    Ok(auth_state_inner(&inner))
}

#[tauri::command]
pub async fn submit_code(
    app: AppHandle,
    state: State<'_, TgState>,
    code: String,
) -> Result<AuthState, String> {
    let client = ensure_connected(&app, &state).await?;
    let mut inner = state.inner.lock().await;

    let Some(token) = inner.login_token.as_ref() else {
        inner.error = Some("Сначала запросите код подтверждения".to_string());
        return Ok(auth_state_inner(&inner));
    };
    let code = code.trim().to_string();
    if code.is_empty() {
        inner.error = Some("Введите код из Telegram".to_string());
        return Ok(auth_state_inner(&inner));
    }

    match client.sign_in(token, &code).await {
        Ok(user) => {
            inner.profile = Some(profile_from_user(&user));
            inner.login_token = None;
            inner.password_token = None;
            inner.error = None;
        }
        Err(SignInError::PasswordRequired(password_token)) => {
            inner.login_token = None;
            inner.password_token = Some(password_token);
            inner.error = None;
        }
        Err(SignInError::InvalidCode) => {
            inner.error = Some("Неверный код подтверждения".to_string());
        }
        Err(SignInError::SignUpRequired) => {
            inner.error = Some(
                "Аккаунта нет. Зарегистрируйтесь в официальном приложении Telegram.".to_string(),
            );
        }
        Err(SignInError::InvalidPassword(token)) => {
            inner.password_token = Some(token);
            inner.error = Some("Неверный пароль".to_string());
        }
        Err(SignInError::Other(err)) => inner.error = Some(friendly(err.to_string())),
    }

    Ok(auth_state_inner(&inner))
}

#[tauri::command]
pub async fn submit_password(
    app: AppHandle,
    state: State<'_, TgState>,
    password: String,
) -> Result<AuthState, String> {
    let client = ensure_connected(&app, &state).await?;
    let mut inner = state.inner.lock().await;

    let Some(token) = inner.password_token.take() else {
        inner.error = Some("Введите код подтверждения заново".to_string());
        return Ok(auth_state_inner(&inner));
    };

    match client.check_password(token, password).await {
        Ok(user) => {
            inner.profile = Some(profile_from_user(&user));
            inner.password_token = None;
            inner.error = None;
        }
        Err(SignInError::InvalidPassword(token)) => {
            inner.password_token = Some(token);
            inner.error = Some("Неверный пароль".to_string());
        }
        Err(SignInError::PasswordRequired(token)) => {
            inner.password_token = Some(token);
            inner.error = Some("Нужен пароль облачной защиты".to_string());
        }
        Err(err) => inner.error = Some(friendly(err.to_string())),
    }

    Ok(auth_state_inner(&inner))
}

#[tauri::command]
pub async fn logout(state: State<'_, TgState>) -> Result<AuthState, String> {
    let mut inner = state.inner.lock().await;
    if let Some(task) = inner.updates_task.take() {
        task.abort();
    }
    if let Some(client) = inner.client.take() {
        let _ = client.sign_out().await;
    }
    inner.session = None;
    inner.login_token = None;
    inner.password_token = None;
    inner.profile = None;
    inner.error = None;
    inner.phone.clear();

    drop(inner);
    state.peers.lock().await.clear();
    state.contacts.lock().await.clear();

    Ok(AuthState {
        status: "idle".to_string(),
        ..Default::default()
    })
}

#[tauri::command]
pub async fn list_chats(
    app: AppHandle,
    state: State<'_, TgState>,
) -> Result<Vec<ChatItem>, String> {
    let client = match ensure_connected(&app, &state).await {
        Ok(client) => client,
        Err(err) => {
            let _ = app.emit("tg-status", "offline");
            return Err(err);
        }
    };
    let mut iter = client.iter_dialogs();
    let mut items = Vec::new();
    let mut refs = HashMap::new();
    let mut full = HashMap::new();

    while let Some(dialog) = iter.next().await.map_err(|err| friendly(err.to_string()))? {
        if items.len() >= 100 {
            break;
        }
        let peer = dialog.peer().clone();
        let peer_id = peer.id().bare_id_unchecked();
        if refs.contains_key(&peer_id) {
            continue;
        }
        let (unread, pinned, read_outbox) = match &dialog.raw {
            tl::enums::Dialog::Dialog(raw) => {
                (raw.unread_count, raw.pinned, raw.read_outbox_max_id)
            }
            tl::enums::Dialog::Folder(raw) => (
                raw.unread_muted_messages_count + raw.unread_unmuted_messages_count,
                raw.pinned,
                0,
            ),
            _ => (0, false, 0),
        };

        refs.insert(peer_id, dialog.peer_ref());
        full.insert(peer_id, peer.clone());

        let last = dialog.last_message.as_ref();
        items.push(ChatItem {
            id: peer_id.to_string(),
            title: peer_title(&peer),
            preview: preview_of(last),
            date: last.map(|message| message.date().as_second()).unwrap_or(0),
            unread,
            pinned,
            muted: false,
            kind: peer_kind(&peer).to_string(),
            premium: peer_premium(&peer),
            verified: peer_verified(&peer),
            read_outbox,
            username: peer_username(&peer),
            online: peer_online(&peer),
            can_post: peer_can_post(&peer),
        });
    }

    state.peers.lock().await.extend(refs);
    state.contacts.lock().await.extend(full);

    Ok(items)
}

#[tauri::command]
pub async fn list_folders(
    app: AppHandle,
    state: State<'_, TgState>,
) -> Result<Vec<FolderItem>, String> {
    let client = ensure_connected(&app, &state).await?;
    let response = client
        .invoke(&tl::functions::messages::GetDialogFilters {})
        .await
        .map_err(|err| friendly(err.to_string()))?;
    let tl::enums::messages::DialogFilters::Filters(response) = response;
    let mut folders = Vec::new();
    for entry in response.filters {
        let tl::types::DialogFilter {
            id,
            title,
            emoticon,
            contacts,
            non_contacts,
            groups,
            broadcasts,
            bots,
            exclude_muted,
            exclude_read,
            pinned_peers,
            include_peers,
            exclude_peers,
            ..
        } = match entry {
            tl::enums::DialogFilter::Filter(filter) => filter,
            tl::enums::DialogFilter::Chatlist(_) | tl::enums::DialogFilter::Default => continue,
        };
        let mut include = Vec::new();
        let mut exclude = Vec::new();
        for peer in pinned_peers.into_iter().chain(include_peers) {
            if let Some(id) = input_peer_id(peer) {
                include.push(id);
            }
        }
        for peer in exclude_peers {
            if let Some(id) = input_peer_id(peer) {
                exclude.push(id);
            }
        }
        let title = match title {
            tl::enums::TextWithEntities::Entities(value) => value.text,
        };
        folders.push(FolderItem {
            id,
            title,
            emoticon,
            contacts,
            non_contacts,
            groups,
            broadcasts,
            bots,
            exclude_muted,
            exclude_read,
            include_peers: include,
            exclude_peers: exclude,
        });
    }
    Ok(folders)
}

#[tauri::command]
pub async fn list_messages(
    app: AppHandle,
    state: State<'_, TgState>,
    peer_id: String,
    offset_id: Option<i32>,
) -> Result<Vec<MessageItem>, String> {
    let client = ensure_connected(&app, &state).await?;
    let id: i64 = peer_id
        .parse()
        .map_err(|_| "Некорректный идентификатор чата".to_string())?;
    let peer_ref = {
        let peers = state.peers.lock().await;
        peers.get(&id).copied()
    }
    .ok_or_else(|| "Чат не найден. Обновите список чатов.".to_string())?;

    let mut iter = client.iter_messages(peer_ref).limit(40);
    if let Some(offset) = offset_id.filter(|value| *value > 0) {
        iter = iter.offset_id(offset);
    }

    let mut messages = Vec::new();
    while let Some(message) = iter.next().await.map_err(|err| friendly(err.to_string()))? {
        messages.push(message_to_item(&message));
    }
    messages.reverse();
    Ok(messages)
}

fn to_input_entity(entity: MessageEntityInput) -> Option<tl::enums::MessageEntity> {
    if entity.length <= 0 || entity.offset < 0 {
        return None;
    }
    let offset = entity.offset;
    let length = entity.length;
    Some(match entity.kind.as_str() {
        "bold" => tl::enums::MessageEntity::Bold(tl::types::MessageEntityBold { offset, length }),
        "italic" => tl::enums::MessageEntity::Italic(tl::types::MessageEntityItalic {
            offset,
            length,
        }),
        "underline" => tl::enums::MessageEntity::Underline(tl::types::MessageEntityUnderline {
            offset,
            length,
        }),
        "strike" => tl::enums::MessageEntity::Strike(tl::types::MessageEntityStrike {
            offset,
            length,
        }),
        "spoiler" => tl::enums::MessageEntity::Spoiler(tl::types::MessageEntitySpoiler {
            offset,
            length,
        }),
        "code" => tl::enums::MessageEntity::Code(tl::types::MessageEntityCode { offset, length }),
        "pre" => tl::enums::MessageEntity::Pre(tl::types::MessageEntityPre {
            offset,
            length,
            language: entity.language.unwrap_or_default(),
        }),
        "blockquote" => {
            tl::enums::MessageEntity::Blockquote(tl::types::MessageEntityBlockquote {
                collapsed: false,
                offset,
                length,
            })
        }
        "textUrl" => tl::enums::MessageEntity::TextUrl(tl::types::MessageEntityTextUrl {
            offset,
            length,
            url: entity.url.unwrap_or_default(),
        }),
        _ => return None,
    })
}

#[tauri::command]
pub async fn send_message(
    app: AppHandle,
    state: State<'_, TgState>,
    peer_id: String,
    text: String,
    entities: Option<Vec<MessageEntityInput>>,
    reply_to: Option<i32>,
) -> Result<MessageItem, String> {
    let client = ensure_connected(&app, &state).await?;
    let id: i64 = peer_id
        .parse()
        .map_err(|_| "Некорректный идентификатор чата".to_string())?;
    let peer_ref = {
        let peers = state.peers.lock().await;
        peers.get(&id).copied()
    }
    .ok_or_else(|| "Чат не найден. Обновите список чатов.".to_string())?;

    if text.trim().is_empty() {
        return Err("Пустое сообщение".to_string());
    }
    if text.chars().count() > 4096 {
        return Err("Сообщение длиннее 4096 символов".to_string());
    }

    let mut input = InputMessage::new()
        .text(text)
        .reply_to(reply_to.filter(|value| *value > 0));
    let entities: Vec<_> = entities
        .unwrap_or_default()
        .into_iter()
        .filter_map(to_input_entity)
        .collect();
    if !entities.is_empty() {
        input = input.fmt_entities(entities);
    }

    let message = client
        .send_message(peer_ref, input)
        .await
        .map_err(|err| friendly(err.to_string()))?;
    Ok(message_to_item(&message))
}

#[tauri::command]
pub async fn edit_message(
    app: AppHandle,
    state: State<'_, TgState>,
    peer_id: String,
    message_id: i32,
    text: String,
    entities: Option<Vec<MessageEntityInput>>,
) -> Result<MessageItem, String> {
    let client = ensure_connected(&app, &state).await?;
    let peer_ref = peer_ref_for(&state, &peer_id).await?;
    if text.trim().is_empty() {
        return Err("Пустое сообщение".to_string());
    }

    let mut input = InputMessage::new().text(text);
    let entities: Vec<_> = entities
        .unwrap_or_default()
        .into_iter()
        .filter_map(to_input_entity)
        .collect();
    if !entities.is_empty() {
        input = input.fmt_entities(entities);
    }

    client
        .edit_message(peer_ref, message_id, input)
        .await
        .map_err(|err| friendly(err.to_string()))?;

    let message = fetch_message(&client, peer_ref, message_id).await?;
    Ok(message_to_item(&message))
}

#[tauri::command]
pub async fn delete_message(
    app: AppHandle,
    state: State<'_, TgState>,
    peer_id: String,
    message_id: i32,
) -> Result<(), String> {
    let client = ensure_connected(&app, &state).await?;
    let peer_ref = peer_ref_for(&state, &peer_id).await?;
    client
        .delete_messages(peer_ref, &[message_id])
        .await
        .map_err(|err| friendly(err.to_string()))?;
    Ok(())
}

#[tauri::command]
pub async fn forward_message(
    app: AppHandle,
    state: State<'_, TgState>,
    peer_id: String,
    target_id: String,
    message_id: i32,
) -> Result<MessageItem, String> {
    let client = ensure_connected(&app, &state).await?;
    let source = peer_ref_for(&state, &peer_id).await?;
    let target = peer_ref_for(&state, &target_id).await?;
    let messages = client
        .forward_messages(target, &[message_id], source)
        .await
        .map_err(|err| friendly(err.to_string()))?;
    messages
        .into_iter()
        .flatten()
        .next()
        .map(|message| message_to_item(&message))
        .ok_or_else(|| "Сообщение не удалось переслать".to_string())
}

#[tauri::command]
pub async fn pin_message(
    app: AppHandle,
    state: State<'_, TgState>,
    peer_id: String,
    message_id: i32,
) -> Result<(), String> {
    let client = ensure_connected(&app, &state).await?;
    let peer_ref = peer_ref_for(&state, &peer_id).await?;
    client
        .pin_message(peer_ref, message_id)
        .await
        .map_err(|err| friendly(err.to_string()))?;
    Ok(())
}

#[tauri::command]
pub async fn send_typing(
    app: AppHandle,
    state: State<'_, TgState>,
    peer_id: String,
) -> Result<(), String> {
    let client = ensure_connected(&app, &state).await?;
    let peer_ref = peer_ref_for(&state, &peer_id).await?;
    let request = tl::functions::messages::SetTyping {
        peer: peer_ref.into(),
        top_msg_id: None,
        action: tl::enums::SendMessageAction::SendMessageTypingAction,
    };
    client
        .invoke(&request)
        .await
        .map_err(|err| friendly(err.to_string()))?;
    Ok(())
}

#[tauri::command]
pub async fn send_media(
    app: AppHandle,
    state: State<'_, TgState>,
    peer_id: String,
    path: String,
) -> Result<MessageItem, String> {
    let client = ensure_connected(&app, &state).await?;
    let id: i64 = peer_id
        .parse()
        .map_err(|_| "Некорректный идентификатор чата".to_string())?;
    let peer_ref = {
        let peers = state.peers.lock().await;
        peers.get(&id).copied()
    }
    .ok_or_else(|| "Чат не найден. Обновите список чатов.".to_string())?;

    let file = std::path::Path::new(&path);
    if !file.is_file() {
        return Err("Файл не найден".to_string());
    }
    let extension = file
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or("")
        .to_lowercase();
    let uploaded = client
        .upload_file(file)
        .await
        .map_err(|err| friendly(err.to_string()))?;
    let input = if matches!(extension.as_str(), "jpg" | "jpeg" | "png") {
        InputMessage::new().photo(uploaded)
    } else {
        InputMessage::new().document(uploaded)
    };
    let message = client
        .send_message(peer_ref, input)
        .await
        .map_err(|err| friendly(err.to_string()))?;
    Ok(message_to_item(&message))
}

#[tauri::command]
pub async fn mark_read(
    app: AppHandle,
    state: State<'_, TgState>,
    peer_id: String,
) -> Result<(), String> {
    let client = ensure_connected(&app, &state).await?;
    let id: i64 = peer_id
        .parse()
        .map_err(|_| "Некорректный идентификатор чата".to_string())?;
    let peer_ref = {
        let peers = state.peers.lock().await;
        peers.get(&id).copied()
    }
    .ok_or_else(|| "Чат не найден".to_string())?;

    let last_id = client
        .iter_messages(peer_ref)
        .limit(1)
        .next()
        .await
        .ok()
        .flatten()
        .map(|message| message.id())
        .unwrap_or(0);

    let input_peer: tl::enums::InputPeer = peer_ref.into();
    let request = tl::functions::messages::ReadHistory {
        peer: input_peer,
        max_id: last_id,
    };
    let _ = client.invoke(&request).await;
    Ok(())
}

#[tauri::command]
pub async fn avatar(
    app: AppHandle,
    state: State<'_, TgState>,
    peer_id: String,
) -> Result<Option<String>, String> {
    let id: i64 = peer_id
        .parse()
        .map_err(|_| "Некорректный идентификатор чата".to_string())?;
    let path = media_dir(&app)?.join(format!("avatar-{id}.jpg"));
    if std::fs::metadata(&path)
        .map(|meta| meta.len() > 0)
        .unwrap_or(false)
    {
        return Ok(Some(path.to_string_lossy().to_string()));
    }
    if path.exists() {
        let _ = std::fs::remove_file(&path);
    }

    let peer = {
        let contacts = state.contacts.lock().await;
        contacts.get(&id).cloned()
    };
    let Some(peer) = peer else {
        return Ok(None);
    };

    let client = match ensure_connected(&app, &state).await {
        Ok(client) => client,
        Err(_) => return Ok(None),
    };

    match peer.photo(true).await {
        Ok(Some(photo)) => {
            let _ = client.download_media(&photo, &path).await;
            if std::fs::metadata(&path)
                .map(|meta| meta.len() > 0)
                .unwrap_or(false)
            {
                Ok(Some(path.to_string_lossy().to_string()))
            } else {
                let _ = std::fs::remove_file(&path);
                Ok(None)
            }
        }
        _ => Ok(None),
    }
}

#[tauri::command]
pub async fn media_url(
    app: AppHandle,
    state: State<'_, TgState>,
    peer_id: String,
    message_id: i32,
) -> Result<Option<String>, String> {
    let client = ensure_connected(&app, &state).await?;
    let id: i64 = peer_id
        .parse()
        .map_err(|_| "Некорректный идентификатор чата".to_string())?;
    let peer_ref = {
        let peers = state.peers.lock().await;
        peers.get(&id).copied()
    }
    .ok_or_else(|| "Чат не найден".to_string())?;

    let message = fetch_message(&client, peer_ref, message_id).await?;
    let Some(media) = message.media() else {
        return Ok(None);
    };

    let path = media_dir(&app)?.join(format!("m{id}_{message_id}.{}", media_ext(&media)));
    if !std::fs::metadata(&path)
        .map(|meta| meta.len() > 0)
        .unwrap_or(false)
    {
        if path.exists() {
            let _ = std::fs::remove_file(&path);
        }
        client
            .download_media(&media, &path)
            .await
            .map_err(|err| friendly(err.to_string()))?;
        if !std::fs::metadata(&path)
            .map(|meta| meta.len() > 0)
            .unwrap_or(false)
        {
            let _ = std::fs::remove_file(&path);
            return Err("Не удалось скачать медиа".to_string());
        }
    }
    Ok(Some(path.to_string_lossy().to_string()))
}

struct GiftDocument(tl::types::Document);

impl grammers_client::media::Downloadable for GiftDocument {
    fn to_raw_input_location(&self) -> Option<tl::enums::InputFileLocation> {
        Some(
            tl::types::InputDocumentFileLocation {
                id: self.0.id,
                access_hash: self.0.access_hash,
                file_reference: self.0.file_reference.clone(),
                thumb_size: String::new(),
            }
            .into(),
        )
    }

    fn size(&self) -> Option<usize> {
        Some(self.0.size as usize)
    }

    fn dc_id(&self) -> Option<i32> {
        Some(self.0.dc_id)
    }
}

#[tauri::command]
pub async fn gift_media(
    app: AppHandle,
    state: State<'_, TgState>,
    peer_id: String,
    message_id: i32,
) -> Result<Option<String>, String> {
    let client = ensure_connected(&app, &state).await?;
    let id: i64 = peer_id
        .parse()
        .map_err(|_| "Некорректный идентификатор чата".to_string())?;
    let peer_ref = {
        let peers = state.peers.lock().await;
        peers.get(&id).copied()
    }
    .ok_or_else(|| "Чат не найден".to_string())?;

    let message = fetch_message(&client, peer_ref, message_id).await?;
    let Some(action) = message.action() else {
        return Ok(None);
    };

    let sticker = match action {
        tl::enums::MessageAction::StarGift(value) => match &value.gift {
            tl::enums::StarGift::Gift(gift) => Some(gift.sticker.clone()),
            tl::enums::StarGift::Unique(_) => None,
        },
        tl::enums::MessageAction::StarGiftUnique(value) => match &value.gift {
            tl::enums::StarGift::Gift(gift) => Some(gift.sticker.clone()),
            tl::enums::StarGift::Unique(_) => None,
        },
        _ => None,
    };
    let Some(sticker) = sticker else {
        return Ok(None);
    };
    let tl::enums::Document::Document(document) = sticker else {
        return Ok(None);
    };

    let path = media_dir(&app)?.join(format!("gift-{id}-{message_id}.tgs"));
    if !std::fs::metadata(&path)
        .map(|meta| meta.len() > 0)
        .unwrap_or(false)
    {
        if path.exists() {
            let _ = std::fs::remove_file(&path);
        }
        if client
            .download_media(&GiftDocument(document), &path)
            .await
            .is_err()
        {
            let _ = std::fs::remove_file(&path);
            return Ok(None);
        }
        if !std::fs::metadata(&path)
            .map(|meta| meta.len() > 0)
            .unwrap_or(false)
        {
            let _ = std::fs::remove_file(&path);
            return Ok(None);
        }
    }
    Ok(Some(path.to_string_lossy().to_string()))
}

#[tauri::command]
pub async fn open_media(
    app: AppHandle,
    state: State<'_, TgState>,
    peer_id: String,
    message_id: i32,
) -> Result<OpenResult, String> {
    let client = ensure_connected(&app, &state).await?;
    let id: i64 = peer_id
        .parse()
        .map_err(|_| "Некорректный идентификатор чата".to_string())?;
    let peer_ref = {
        let peers = state.peers.lock().await;
        peers.get(&id).copied()
    }
    .ok_or_else(|| "Чат не найден".to_string())?;

    let message = fetch_message(&client, peer_ref, message_id).await?;
    let Some(media) = message.media() else {
        return Ok(OpenResult {
            ok: false,
            error: Some("В сообщении нет медиа".to_string()),
        });
    };

    let default_name = format!("macgram-{message_id}.{}", media_ext(&media));
    let raw_name = media_file_name(&media).unwrap_or(default_name);
    let file_name = std::path::Path::new(&raw_name)
        .file_name()
        .map(|name| name.to_string_lossy().to_string())
        .unwrap_or_else(|| format!("macgram-{message_id}"));

    let dir = std::env::temp_dir().join("MacGram");
    if let Err(err) = std::fs::create_dir_all(&dir) {
        return Ok(OpenResult {
            ok: false,
            error: Some(err.to_string()),
        });
    }
    let path = dir.join(file_name);

    if let Err(err) = client.download_media(&media, &path).await {
        return Ok(OpenResult {
            ok: false,
            error: Some(friendly(err.to_string())),
        });
    }

    match open::that(&path) {
        Ok(()) => Ok(OpenResult {
            ok: true,
            error: None,
        }),
        Err(err) => Ok(OpenResult {
            ok: false,
            error: Some(err.to_string()),
        }),
    }
}

#[tauri::command]
pub async fn click_button(
    app: AppHandle,
    state: State<'_, TgState>,
    peer_id: String,
    message_id: i32,
    data: String,
) -> Result<String, String> {
    let client = ensure_connected(&app, &state).await?;
    let id: i64 = peer_id
        .parse()
        .map_err(|_| "Некорректный идентификатор чата".to_string())?;
    let peer_ref = {
        let peers = state.peers.lock().await;
        peers.get(&id).copied()
    }
    .ok_or_else(|| "Чат не найден".to_string())?;

    let request = tl::functions::messages::GetBotCallbackAnswer {
        game: false,
        peer: peer_ref.into(),
        msg_id: message_id,
        data: Some(hex_decode(&data)?),
        password: None,
    };
    let answer = client
        .invoke(&request)
        .await
        .map_err(|err| friendly(err.to_string()))?;

    match answer {
        tl::enums::messages::BotCallbackAnswer::Answer(answer) => {
            if let Some(url) = answer.url {
                let _ = open::that(url);
            }
            Ok(answer.message.unwrap_or_default())
        }
        _ => Ok(String::new()),
    }
}

async fn peer_ref_for(state: &TgState, peer_id: &str) -> Result<PeerRef, String> {
    let id: i64 = peer_id
        .parse()
        .map_err(|_| "Некорректный идентификатор чата".to_string())?;
    state
        .peers
        .lock()
        .await
        .get(&id)
        .copied()
        .ok_or_else(|| "Чат не найден".to_string())
}

#[tauri::command]
pub async fn peer_info(
    app: AppHandle,
    state: State<'_, TgState>,
    peer_id: String,
) -> Result<PeerInfo, String> {
    let client = ensure_connected(&app, &state).await?;
    let peer_ref = peer_ref_for(&state, &peer_id).await?;

    let mut info = PeerInfo {
        id: peer_id.clone(),
        title: None,
        kind: "user".to_string(),
        about: None,
        username: None,
        participants: None,
        online: None,
        admins: None,
        banned: None,
        premium: false,
        verified: false,
        scam: false,
        fake: false,
        can_post: true,
        is_admin: false,
        linked_title: None,
        linked_id: None,
        target_message: None,
    };

    match peer_ref.id.kind() {
        PeerKind::User => {
            let full = client
                .invoke(&tl::functions::users::GetFullUser {
                    id: peer_ref.into(),
                })
                .await
                .map_err(|err| friendly(err.to_string()))?;
            let tl::enums::users::UserFull::Full(full) = full;
            if let Some(user) = full.users.into_iter().find_map(|value| match value {
                tl::enums::User::User(raw) => Some(raw),
                _ => None,
            }) {
                info.title = Some(
                    [user.first_name.as_deref(), user.last_name.as_deref()]
                        .into_iter()
                        .flatten()
                        .collect::<Vec<_>>()
                        .join(" ")
                        .trim()
                        .to_string(),
                );
                info.username = user.username.clone();
                info.premium = user.premium;
                info.verified = user.verified;
                info.scam = user.scam;
                info.fake = user.fake;
                info.online = Some(match user.status {
                    Some(tl::enums::UserStatus::Online(_)) => 1,
                    _ => 0,
                });
            }
            info.about = match full.full_user {
                tl::enums::UserFull::Full(full) => full.about,
            };
        }
        PeerKind::Channel => {
            let full = client
                .invoke(&tl::functions::channels::GetFullChannel {
                    channel: peer_ref.into(),
                })
                .await
                .map_err(|err| friendly(err.to_string()))?;
            let tl::enums::messages::ChatFull::Full(full) = full;
            if let Some(channel) = full.chats.into_iter().find_map(|value| match value {
                tl::enums::Chat::Channel(raw) => Some(raw),
                _ => None,
            }) {
                info.title = Some(channel.title.clone());
                info.kind = if channel.broadcast {
                    "channel".to_string()
                } else {
                    "group".to_string()
                };
                info.username = channel.username.clone();
                info.verified = channel.verified;
                info.scam = channel.scam;
                info.fake = channel.fake;
                info.can_post = if channel.broadcast {
                    channel
                        .admin_rights
                        .as_ref()
                        .and_then(|rights| match rights {
                            tl::enums::ChatAdminRights::Rights(rights) => {
                                Some(rights.post_messages)
                            }
                        })
                        .unwrap_or(false)
                } else {
                    true
                };
                info.is_admin = channel.admin_rights.is_some();
            }
            match full.full_chat {
                tl::enums::ChatFull::ChannelFull(tl::types::ChannelFull {
                    about,
                    participants_count,
                    online_count,
                    admins_count,
                    banned_count,
                    linked_chat_id,
                    ..
                }) => {
                    info.about = Some(about);
                    info.participants = participants_count.map(i64::from);
                    info.online = online_count.map(i64::from);
                    info.admins = admins_count.map(i64::from);
                    info.banned = banned_count.map(i64::from);
                    info.linked_id = linked_chat_id.map(|id| peer_id_string(PeerKind::Channel, id));
                }
                tl::enums::ChatFull::Full(tl::types::ChatFull {
                    about,
                    participants,
                    ..
                }) => {
                    info.about = Some(about);
                    info.participants = Some(chat_participant_count(&participants));
                }
                tl::enums::ChatFull::CommunityFull(tl::types::CommunityFull { about, .. }) => {
                    info.about = Some(about);
                }
            }
        }
        PeerKind::Chat => {
            let full = client
                .invoke(&tl::functions::messages::GetFullChat {
                    chat_id: peer_ref.id.bare_id_unchecked(),
                })
                .await
                .map_err(|err| friendly(err.to_string()))?;
            info.kind = "group".to_string();
            let tl::enums::messages::ChatFull::Full(full) = full;
            if let Some(chat) = full.chats.into_iter().find_map(|value| match value {
                tl::enums::Chat::Chat(raw) => Some(raw),
                _ => None,
            }) {
                info.title = Some(chat.title.clone());
                info.can_post = !chat.deactivated;
                info.is_admin = false;
            }
            match full.full_chat {
                tl::enums::ChatFull::Full(tl::types::ChatFull {
                    about,
                    participants,
                    ..
                }) => {
                    info.about = Some(about);
                    info.participants = Some(chat_participant_count(&participants));
                }
                tl::enums::ChatFull::ChannelFull(tl::types::ChannelFull {
                    about,
                    participants_count,
                    ..
                }) => {
                    info.about = Some(about);
                    info.participants = participants_count.map(i64::from);
                }
                tl::enums::ChatFull::CommunityFull(tl::types::CommunityFull { about, .. }) => {
                    info.about = Some(about);
                }
            }
        }
    }

    if let Some(linked) = info.linked_id.clone() {
        if let Ok(id) = linked.parse::<i64>() {
            let linked_ref = state.peers.lock().await.get(&id).copied();
            if matches!(
                linked_ref.map(|value| value.id.kind()),
                Some(PeerKind::Channel)
            ) {
                let title = state
                    .contacts
                    .lock()
                    .await
                    .get(&id)
                    .map(peer_title)
                    .filter(|value| !value.is_empty());
                info.linked_title = title;
            }
        }
    }

    Ok(info)
}

fn chat_participant_count(participants: &tl::enums::ChatParticipants) -> i64 {
    match participants {
        tl::enums::ChatParticipants::Participants(list) => list.participants.len() as i64,
        tl::enums::ChatParticipants::Forbidden(_) => 0,
    }
}

#[tauri::command]
pub async fn resolve_peer(
    app: AppHandle,
    state: State<'_, TgState>,
    username: String,
) -> Result<Option<ChatItem>, String> {
    let client = ensure_connected(&app, &state).await?;
    let trimmed = username.trim().trim_start_matches('@').to_string();
    if trimmed.is_empty() {
        return Ok(None);
    }
    let peer = client
        .resolve_username(&trimmed)
        .await
        .map_err(|err| friendly(err.to_string()))?;
    let Some(peer) = peer else {
        return Ok(None);
    };
    Ok(Some(ChatItem {
        id: peer_id_of(&peer).to_string(),
        title: peer_title(&peer),
        preview: String::new(),
        date: 0,
        unread: 0,
        pinned: false,
        muted: false,
        kind: peer_kind(&peer).to_string(),
        premium: peer_premium(&peer),
        verified: peer_verified(&peer),
        read_outbox: 0,
        username: peer_username(&peer),
        online: peer_online(&peer),
        can_post: peer_can_post(&peer),
    }))
}

#[tauri::command]
pub async fn sticker_packs(
    app: AppHandle,
    state: State<'_, TgState>,
) -> Result<Vec<StickerPack>, String> {
    let _ = &state;
    let client = ensure_connected(&app, &state).await?;
    let result = client
        .invoke(&tl::functions::messages::GetAllStickers { hash: 0 })
        .await
        .map_err(|err| friendly(err.to_string()))?;
    let tl::enums::messages::AllStickers::Stickers(all) = result else {
        return Ok(Vec::new());
    };
    let mut packs = Vec::new();
    for set in all.sets {
        let tl::enums::StickerSet::Set(set) = set;
        packs.push(StickerPack {
            id: set.short_name,
            title: set.title,
            kind: if set.emojis {
                "emoji".to_string()
            } else {
                "sticker".to_string()
            },
            count: set.count,
        });
    }
    Ok(packs)
}

#[tauri::command]
pub async fn send_reaction(
    app: AppHandle,
    state: State<'_, TgState>,
    peer_id: String,
    message_id: i32,
    emoji: String,
) -> Result<(), String> {
    let client = ensure_connected(&app, &state).await?;
    let peer_ref = peer_ref_for(&state, &peer_id).await?;
    client
        .send_reactions(
            peer_ref,
            message_id,
            InputReactions::emoticon(emoji).add_to_recent(),
        )
        .await
        .map_err(|err| friendly(err.to_string()))?;
    Ok(())
}

async fn fetch_message(
    client: &Client,
    peer_ref: PeerRef,
    message_id: i32,
) -> Result<Message, String> {
    client
        .iter_messages(peer_ref)
        .offset_id(message_id.saturating_add(1))
        .limit(1)
        .next()
        .await
        .map_err(|err| friendly(err.to_string()))?
        .ok_or_else(|| "Сообщение не найдено".to_string())
}

fn profile_from_user(user: &User) -> Profile {
    if let tl::enums::User::User(raw) = &user.raw {
        Profile {
            id: raw.id.to_string(),
            name: user.full_name(),
            username: raw.username.clone(),
            phone: raw.phone.clone(),
            premium: raw.premium,
        }
    } else {
        Profile {
            id: "0".to_string(),
            name: "Вы".to_string(),
            ..Default::default()
        }
    }
}

fn peer_title(peer: &Peer) -> String {
    match peer {
        Peer::User(user) => {
            let full = user.full_name();
            if full.trim().is_empty() {
                user.username().unwrap_or("Пользователь").to_string()
            } else {
                full
            }
        }
        _ => peer.name().unwrap_or("Без названия").to_string(),
    }
}

fn peer_kind(peer: &Peer) -> &'static str {
    match peer {
        Peer::User(_) => "user",
        Peer::Channel(channel) => match channel.kind() {
            Some(ChannelKind::Broadcast) => "channel",
            _ => "group",
        },
        _ => "group",
    }
}

fn peer_premium(peer: &Peer) -> bool {
    match peer {
        Peer::User(user) => matches!(&user.raw, tl::enums::User::User(raw) if raw.premium),
        _ => false,
    }
}

fn peer_verified(peer: &Peer) -> bool {
    match peer {
        Peer::User(user) => user.verified(),
        Peer::Channel(channel) => channel.raw.verified,
        _ => false,
    }
}

fn peer_username(peer: &Peer) -> Option<String> {
    peer.username().map(str::to_string)
}

fn peer_online(peer: &Peer) -> bool {
    match peer {
        Peer::User(user) => matches!(user.status(), tl::enums::UserStatus::Online(_)),
        _ => false,
    }
}

fn peer_can_post(peer: &Peer) -> bool {
    match peer {
        Peer::User(_) => true,
        Peer::Channel(channel) => match channel.kind() {
            Some(ChannelKind::Broadcast) => channel
                .admin_rights()
                .map(|rights| rights.post_messages)
                .unwrap_or(false),
            _ => true,
        },
        Peer::Group(_) | Peer::Community(_) => true,
    }
}

fn peer_is_admin(peer: &Peer) -> bool {
    match peer {
        Peer::User(_) => false,
        Peer::Channel(channel) => channel.admin_rights().is_some(),
        Peer::Group(group) => peer_group_creator(group),
        Peer::Community(_) => false,
    }
}

fn peer_group_creator(group: &grammers_client::peer::Group) -> bool {
    match &group.raw {
        tl::enums::Chat::Chat(chat) => chat.creator,
        tl::enums::Chat::Forbidden(_) => true,
        _ => false,
    }
}

fn peer_id_of(peer: &Peer) -> i64 {
    peer.id().bare_id_unchecked()
}

fn raw_peer_id(peer: &tl::enums::Peer) -> i64 {
    match peer {
        tl::enums::Peer::User(value) => value.user_id,
        tl::enums::Peer::Chat(value) => -value.chat_id,
        tl::enums::Peer::Channel(value) => -value.channel_id - 1_000_000_000_000,
    }
}

fn peer_id_string(kind: PeerKind, id: i64) -> String {
    match kind {
        PeerKind::User => id.to_string(),
        PeerKind::Chat => (-id).to_string(),
        PeerKind::Channel => (-id - 1_000_000_000_000).to_string(),
    }
}

fn input_peer_id(peer: tl::enums::InputPeer) -> Option<String> {
    match peer {
        tl::enums::InputPeer::User(value) => Some(peer_id_string(PeerKind::User, value.user_id)),
        tl::enums::InputPeer::Chat(value) => Some(peer_id_string(PeerKind::Chat, value.chat_id)),
        tl::enums::InputPeer::Channel(value) => {
            Some(peer_id_string(PeerKind::Channel, value.channel_id))
        }
        tl::enums::InputPeer::UserFromMessage(value) => {
            Some(peer_id_string(PeerKind::User, value.user_id))
        }
        tl::enums::InputPeer::ChannelFromMessage(value) => {
            Some(peer_id_string(PeerKind::Channel, value.channel_id))
        }
        _ => None,
    }
}

fn notify_new_message(app: &AppHandle, message: &Message) {
    if message.outgoing() {
        return;
    }
    let focused = app
        .get_webview_window("main")
        .and_then(|window| window.is_focused().ok())
        .unwrap_or(false);
    if focused {
        return;
    }
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|value| value.as_secs() as i64)
        .unwrap_or(0);
    if now - message.date().as_second() > 300 {
        return;
    }
    let title = message
        .sender()
        .map(peer_title)
        .unwrap_or_else(|| "MacGram".to_string());
    let body = if message.text().trim().is_empty() {
        message
            .media()
            .as_ref()
            .map(media_label)
            .unwrap_or("Новое сообщение")
            .to_string()
    } else {
        message.text().chars().take(180).collect()
    };
    let _ = app.notification().builder().title(title).body(body).show();
}

fn hex_encode(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

fn hex_decode(value: &str) -> Result<Vec<u8>, String> {
    if value.len() % 2 != 0 || !value.is_ascii() {
        return Err("Некорректные данные кнопки".to_string());
    }
    (0..value.len())
        .step_by(2)
        .map(|index| {
            u8::from_str_radix(&value[index..index + 2], 16)
                .map_err(|_| "Некорректные данные кнопки".to_string())
        })
        .collect()
}

fn reply_buttons(message: &Message) -> Vec<Vec<BotButton>> {
    let Some(markup) = message.reply_markup() else {
        return Vec::new();
    };
    let tl::enums::ReplyMarkup::ReplyInlineMarkup(rows) = markup else {
        return Vec::new();
    };
    rows.rows
        .into_iter()
        .map(|row| {
            let tl::enums::KeyboardInlineButtonRow::Row(row) = row;
            row.buttons
                .into_iter()
                .map(|button| {
                    let tl::enums::KeyboardInlineButton::Button(button) = button;
                    let (url, data, kind) = match button.r#type {
                        tl::enums::InlineButtonType::Url(value) => (Some(value.url), None, "url"),
                        tl::enums::InlineButtonType::WebView(value) => (Some(value.url), None, "webapp"),
                        tl::enums::InlineButtonType::Callback(value) => {
                            (None, Some(hex_encode(&value.data)), "callback")
                        }
                        tl::enums::InlineButtonType::Copy(value) => (None, Some(value.copy_text), "copy"),
                        _ => (None, None, "unsupported"),
                    };
                    BotButton {
                        text: button.text,
                        url,
                        data,
                        kind: kind.to_string(),
                    }
                })
                .collect()
        })
        .filter(|row: &Vec<BotButton>| !row.is_empty())
        .collect()
}

fn reply_keyboard(message: &Message) -> Option<Vec<Vec<BotButton>>> {
    let markup = message.reply_markup()?;
    let tl::enums::ReplyMarkup::ReplyKeyboardMarkup(markup) = markup else {
        return None;
    };
    let rows: Vec<Vec<BotButton>> = markup
        .rows
        .into_iter()
        .map(|row| {
            let tl::enums::KeyboardButtonRow::Row(row) = row;
            row.buttons
                .into_iter()
                .map(|button| {
                    let tl::enums::KeyboardButton::Button(button) = button;
                    let (url, kind) = match button.r#type {
                        tl::enums::ButtonType::SimpleWebView(value) => (Some(value.url), "webapp"),
                        _ => (None, "text"),
                    };
                    BotButton {
                        text: button.text,
                        url,
                        data: None,
                        kind: kind.to_string(),
                    }
                })
                .collect()
        })
        .filter(|row: &Vec<BotButton>| !row.is_empty())
        .collect();
    if rows.is_empty() {
        None
    } else {
        Some(rows)
    }
}

fn rarity_label(rarity: &tl::enums::StarGiftAttributeRarity) -> String {
    match rarity {
        tl::enums::StarGiftAttributeRarity::Uncommon => "необычный".to_string(),
        tl::enums::StarGiftAttributeRarity::Rare => "редкий".to_string(),
        tl::enums::StarGiftAttributeRarity::Epic => "эпический".to_string(),
        tl::enums::StarGiftAttributeRarity::Legendary => "легендарный".to_string(),
        tl::enums::StarGiftAttributeRarity::Rarity(value) => {
            format!("{:.1}%", value.permille as f64 / 10.0)
        }
    }
}

fn gift_background(gift: &tl::types::StarGift) -> (Option<i64>, Option<i64>, Option<i64>) {
    match &gift.background {
        Some(tl::enums::StarGiftBackground::Background(background)) => (
            Some(background.center_color as i64),
            Some(background.edge_color as i64),
            Some(background.text_color as i64),
        ),
        _ => (None, None, None),
    }
}

fn simple_gift(gift: &tl::types::StarGift, upgraded: bool, number: Option<i32>) -> GiftInfo {
    let (center, edge, text) = gift_background(gift);
    GiftInfo {
        title: gift
            .title
            .clone()
            .unwrap_or_else(|| "Подарок Telegram".to_string()),
        subtitle: Some(if upgraded {
            "улучшен до уникального".to_string()
        } else {
            format!("{} звёзд", gift.stars)
        }),
        stars: Some(gift.stars),
        upgraded,
        limited: gift.limited,
        number,
        has_sticker: true,
        center_color: center,
        edge_color: edge,
        text_color: text,
        ..Default::default()
    }
}

fn unique_gift(gift: &tl::types::StarGiftUnique) -> GiftInfo {
    let mut model = None;
    let mut pattern = None;
    let mut backdrop = None;
    let mut center = None;
    let mut edge = None;
    let mut text = None;
    let mut rarity = None;

    for attribute in &gift.attributes {
        match attribute {
            tl::enums::StarGiftAttribute::Model(value) => {
                model = Some(value.name.clone());
                rarity = Some(rarity_label(&value.rarity));
            }
            tl::enums::StarGiftAttribute::Pattern(value) => {
                pattern = Some(value.name.clone());
            }
            tl::enums::StarGiftAttribute::Backdrop(value) => {
                backdrop = Some(value.name.clone());
                center = Some(value.center_color as i64);
                edge = Some(value.edge_color as i64);
                text = Some(value.text_color as i64);
            }
            _ => {}
        }
    }

    GiftInfo {
        title: gift.title.clone(),
        subtitle: Some("уникальный подарок".to_string()),
        unique: true,
        upgraded: true,
        number: Some(gift.num),
        slug: Some(gift.slug.clone()),
        model,
        pattern,
        backdrop,
        rarity,
        center_color: center,
        edge_color: edge,
        text_color: text,
        ..Default::default()
    }
}

fn gift_info(message: &Message) -> Option<GiftInfo> {
    let action = message.action()?;
    match action {
        tl::enums::MessageAction::StarGift(value) => Some(match &value.gift {
            tl::enums::StarGift::Gift(gift) => simple_gift(gift, value.upgraded, value.gift_num),
            tl::enums::StarGift::Unique(gift) => unique_gift(gift),
        }),
        tl::enums::MessageAction::StarGiftUnique(value) => Some(match &value.gift {
            tl::enums::StarGift::Gift(gift) => {
                let mut info = simple_gift(gift, true, None);
                info.unique = true;
                info.subtitle = Some("NFT-подарок".to_string());
                info
            }
            tl::enums::StarGift::Unique(gift) => unique_gift(gift),
        }),
        tl::enums::MessageAction::GiftStars(value) => Some(GiftInfo {
            title: "Звёзды Telegram".to_string(),
            subtitle: Some(format!("{} звёзд", value.stars)),
            stars: Some(value.stars),
            ..Default::default()
        }),
        tl::enums::MessageAction::GiftPremium(value) => Some(GiftInfo {
            title: "Telegram Premium".to_string(),
            subtitle: Some(format!("{} дней подписки", value.days)),
            ..Default::default()
        }),
        _ => None,
    }
}

fn preview_of(message: Option<&Message>) -> String {
    let Some(message) = message else {
        return String::new();
    };
    let text = message.text().replace('\n', " ");
    if !text.trim().is_empty() {
        return text;
    }
    message
        .media()
        .as_ref()
        .map(media_label)
        .unwrap_or_default()
        .to_string()
}

fn media_label(media: &Media) -> &'static str {
    match media {
        Media::Photo(_) => "Фото",
        Media::Sticker(_) => "Стикер",
        Media::Document(document) => {
            let mime = document.mime_type().unwrap_or("");
            if mime.starts_with("video/") {
                "Видео"
            } else if mime.starts_with("audio/") {
                "Аудио"
            } else {
                "Файл"
            }
        }
        Media::Contact(_) => "Контакт",
        Media::Poll(_) => "Опрос",
        Media::Geo(_) | Media::GeoLive(_) | Media::Venue(_) => "Геопозиция",
        Media::Dice(_) => "Стикер",
        _ => "Медиа",
    }
}

fn entity_info(entity: &tl::enums::MessageEntity) -> Option<MessageEntityInfo> {
    let (kind, offset, length, url, language) = match entity {
        tl::enums::MessageEntity::Bold(value) => ("bold", value.offset, value.length, None, None),
        tl::enums::MessageEntity::Italic(value) => ("italic", value.offset, value.length, None, None),
        tl::enums::MessageEntity::Underline(value) => {
            ("underline", value.offset, value.length, None, None)
        }
        tl::enums::MessageEntity::Strike(value) => ("strike", value.offset, value.length, None, None),
        tl::enums::MessageEntity::Spoiler(value) => ("spoiler", value.offset, value.length, None, None),
        tl::enums::MessageEntity::Code(value) => ("code", value.offset, value.length, None, None),
        tl::enums::MessageEntity::Pre(value) => (
            "pre",
            value.offset,
            value.length,
            None,
            Some(value.language.clone()),
        ),
        tl::enums::MessageEntity::Blockquote(value) => {
            ("blockquote", value.offset, value.length, None, None)
        }
        tl::enums::MessageEntity::TextUrl(value) => (
            "textUrl",
            value.offset,
            value.length,
            Some(value.url.clone()),
            None,
        ),
        tl::enums::MessageEntity::Url(value) => ("url", value.offset, value.length, None, None),
        tl::enums::MessageEntity::Mention(value) => {
            ("mention", value.offset, value.length, None, None)
        }
        tl::enums::MessageEntity::Hashtag(value) => {
            ("hashtag", value.offset, value.length, None, None)
        }
        _ => return None,
    };
    Some(MessageEntityInfo {
        kind: kind.to_string(),
        offset,
        length,
        url,
        language,
    })
}

fn message_entities(message: &Message) -> Vec<MessageEntityInfo> {
    let tl::enums::Message::Message(raw) = &message.raw else {
        return Vec::new();
    };
    raw.entities
        .as_ref()
        .map(|entities| entities.iter().filter_map(entity_info).collect())
        .unwrap_or_default()
}

fn message_to_item(message: &Message) -> MessageItem {
    let media = message.media().as_ref().and_then(media_info);
    let text = message.text().to_string();
    let sender_name = if message.outgoing() {
        String::new()
    } else {
        message
            .sender()
            .map(|peer| peer_title(&peer))
            .unwrap_or_default()
    };
    let peer_id = message.peer_id().bare_id_unchecked().to_string();

    MessageItem {
        id: message.id(),
        peer_id,
        text: text.clone(),
        date: message.date().as_second(),
        out: message.outgoing(),
        sender_name,
        media: media.clone(),
        service: message.action().is_some() && text.is_empty() && media.is_none(),
        buttons: reply_buttons(message),
        keyboard: reply_keyboard(message),
        gift: gift_info(message),
        entities: message_entities(message),
    }
}

fn media_info(media: &Media) -> Option<MediaInfo> {
    match media {
        Media::Photo(_) => Some(MediaInfo {
            kind: "photo".to_string(),
            mime: None,
            name: None,
            size: None,
        }),
        Media::Sticker(sticker) => Some(MediaInfo {
            kind: "sticker".to_string(),
            mime: sticker.document.mime_type().map(str::to_string),
            name: sticker.document.name().map(str::to_string),
            size: sticker.document.size().map(|size| size as u64),
        }),
        Media::Document(document) => {
            let mime = document.mime_type().map(str::to_string);
            let kind = if document.is_animated() {
                "gif"
            } else if mime
                .as_deref()
                .map(|value| value.starts_with("video/"))
                .unwrap_or(false)
            {
                "video"
            } else if mime
                .as_deref()
                .map(|value| value.starts_with("audio/"))
                .unwrap_or(false)
            {
                "audio"
            } else {
                "document"
            };
            Some(MediaInfo {
                kind: kind.to_string(),
                mime,
                name: document.name().map(str::to_string),
                size: document.size().map(|size| size as u64),
            })
        }
        Media::Contact(_) => Some(MediaInfo {
            kind: "contact".to_string(),
            mime: None,
            name: None,
            size: None,
        }),
        Media::Poll(_) => Some(MediaInfo {
            kind: "poll".to_string(),
            mime: None,
            name: None,
            size: None,
        }),
        Media::Geo(_) | Media::GeoLive(_) | Media::Venue(_) => Some(MediaInfo {
            kind: "geo".to_string(),
            mime: None,
            name: None,
            size: None,
        }),
        Media::Dice(_) => Some(MediaInfo {
            kind: "sticker".to_string(),
            mime: None,
            name: None,
            size: None,
        }),
        _ => None,
    }
}

fn media_ext(media: &Media) -> &'static str {
    let mime = match media {
        Media::Photo(_) => return "jpg",
        Media::Sticker(sticker) => sticker.document.mime_type(),
        Media::Document(document) => document.mime_type(),
        _ => None,
    };
    match mime.unwrap_or("") {
        value if value.contains("jpeg") => "jpg",
        value if value.contains("png") => "png",
        value if value.contains("webp") => "webp",
        value if value.contains("gif") => "gif",
        value if value.contains("mp4") => "mp4",
        value if value.contains("webm") => "webm",
        value if value.contains("quicktime") => "mov",
        value if value.contains("mpeg") => "mp3",
        value if value.contains("ogg") => "ogg",
        value if value.contains("pdf") => "pdf",
        value if value.contains("zip") => "zip",
        _ => "bin",
    }
}

fn media_file_name(media: &Media) -> Option<String> {
    match media {
        Media::Document(document) => document.name().map(str::to_string),
        Media::Sticker(sticker) => sticker.document.name().map(str::to_string),
        _ => None,
    }
}

fn peer_ref_from_parts(kind: PeerKind, id: i64, access_hash: Option<i64>) -> PeerRef {
    let peer_id = match kind {
        PeerKind::User => PeerId::user_unchecked(id),
        PeerKind::Chat => PeerId::chat_unchecked(id),
        PeerKind::Channel => PeerId::channel_unchecked(id),
    };
    PeerRef {
        id: peer_id,
        auth: PeerAuth::from_hash(access_hash.unwrap_or(0)),
    }
}

fn raw_peer_bare_id(peer: &tl::enums::Peer) -> i64 {
    match peer {
        tl::enums::Peer::User(value) => value.user_id,
        tl::enums::Peer::Chat(value) => value.chat_id,
        tl::enums::Peer::Channel(value) => value.channel_id,
    }
}

fn story_kind(media: &tl::enums::MessageMedia) -> String {
    match media {
        tl::enums::MessageMedia::Photo(_) => "photo".to_string(),
        tl::enums::MessageMedia::Document(document) => {
            if document.video {
                "video".to_string()
            } else {
                "document".to_string()
            }
        }
        _ => "media".to_string(),
    }
}

fn story_entry(item: &tl::enums::StoryItem) -> Option<StoryEntry> {
    let tl::enums::StoryItem::Item(story) = item else {
        return None;
    };
    Some(StoryEntry {
        id: story.id,
        date: story.date as i64,
        expire: story.expire_date as i64,
        caption: story.caption.clone().unwrap_or_default(),
        kind: story_kind(&story.media),
        out: story.out,
    })
}

fn story_titles(
    users: &[tl::enums::User],
    chats: &[tl::enums::Chat],
) -> (HashMap<i64, String>, HashMap<i64, String>) {
    let mut user_titles = HashMap::new();
    let mut chat_titles = HashMap::new();

    for user in users {
        if let tl::enums::User::User(raw) = user {
            let name = [raw.first_name.as_deref(), raw.last_name.as_deref()]
                .into_iter()
                .flatten()
                .collect::<Vec<_>>()
                .join(" ");
            let name = if name.trim().is_empty() {
                raw.username
                    .clone()
                    .unwrap_or_else(|| "Пользователь".to_string())
            } else {
                name
            };
            user_titles.insert(raw.id, name);
        }
    }

    for chat in chats {
        match chat {
            tl::enums::Chat::Chat(raw) => {
                chat_titles.insert(raw.id, raw.title.clone());
            }
            tl::enums::Chat::Channel(raw) => {
                chat_titles.insert(raw.id, raw.title.clone());
            }
            tl::enums::Chat::Forbidden(raw) => {
                chat_titles.insert(raw.id, raw.title.clone());
            }
            tl::enums::Chat::ChannelForbidden(raw) => {
                chat_titles.insert(raw.id, raw.title.clone());
            }
            _ => {}
        }
    }

    (user_titles, chat_titles)
}

#[tauri::command]
pub async fn list_archived(
    app: AppHandle,
    state: State<'_, TgState>,
) -> Result<Vec<ChatItem>, String> {
    let client = ensure_connected(&app, &state).await?;
    let request = tl::functions::messages::GetDialogs {
        exclude_pinned: true,
        folder_id: Some(1),
        offset_date: 0,
        offset_id: 0,
        offset_peer: tl::enums::InputPeer::Empty,
        limit: 100,
        hash: 0,
    };
    let response = client
        .invoke(&request)
        .await
        .map_err(|err| friendly(err.to_string()))?;

    let (dialogs, messages, chats, users) = match response {
        tl::enums::messages::Dialogs::Dialogs(value) => {
            (value.dialogs, value.messages, value.chats, value.users)
        }
        tl::enums::messages::Dialogs::Slice(value) => {
            (value.dialogs, value.messages, value.chats, value.users)
        }
        tl::enums::messages::Dialogs::NotModified(_) => return Ok(Vec::new()),
    };

    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|value| value.as_secs() as i64)
        .unwrap_or(0);

    let mut refs = HashMap::new();
    let mut contacts = HashMap::new();

    for user in users {
        if let tl::enums::User::User(raw) = &user {
            refs.insert(
                raw.id,
                peer_ref_from_parts(PeerKind::User, raw.id, raw.access_hash),
            );
        }
        let peer = Peer::User(User::from_raw(&client, user));
        contacts.insert(peer_id_of(&peer), peer);
    }

    for chat in chats {
        let id = match &chat {
            tl::enums::Chat::Chat(raw) => raw.id,
            tl::enums::Chat::Channel(raw) => raw.id,
            tl::enums::Chat::Forbidden(raw) => raw.id,
            tl::enums::Chat::ChannelForbidden(raw) => raw.id,
            _ => 0,
        };
        if id > 0 {
            let (kind, hash) = match &chat {
                tl::enums::Chat::Channel(raw) => (PeerKind::Channel, raw.access_hash),
                tl::enums::Chat::ChannelForbidden(raw) => (PeerKind::Channel, Some(raw.access_hash)),
                _ => (PeerKind::Chat, None),
            };
            refs.insert(id, peer_ref_from_parts(kind, id, hash));
        }
        let peer = Peer::from_raw(&client, chat);
        contacts.insert(peer_id_of(&peer), peer);
    }

    let mut items = Vec::new();
    for dialog in dialogs {
        let tl::enums::Dialog::Dialog(value) = dialog else {
            continue;
        };
        let bare_id = raw_peer_bare_id(&value.peer);
        let Some(peer) = contacts.get(&bare_id) else {
            continue;
        };
        let last = messages.iter().find_map(|message| match message {
            tl::enums::Message::Message(raw) if raw.id == value.top_message => Some(raw),
            _ => None,
        });
        let preview = last
            .map(|raw| {
                let text = raw.message.clone();
                if text.trim().is_empty() {
                    if raw.media.is_some() {
                        "Медиа".to_string()
                    } else {
                        String::new()
                    }
                } else {
                    text
                }
            })
            .unwrap_or_default();
        let date = last.map(|raw| raw.date as i64).unwrap_or(0);
        let muted = match &value.notify_settings {
            tl::enums::PeerNotifySettings::Settings(settings) => settings
                .mute_until
                .map(|until| until == i32::MAX || until as i64 > now)
                .unwrap_or(false),
        };

        items.push(ChatItem {
            id: bare_id.to_string(),
            title: peer_title(peer),
            preview: preview.replace('\n', " "),
            date,
            unread: value.unread_count,
            pinned: value.pinned,
            muted,
            kind: peer_kind(peer).to_string(),
            premium: peer_premium(peer),
            verified: peer_verified(peer),
            read_outbox: value.read_outbox_max_id,
            username: peer_username(peer),
            online: peer_online(peer),
            can_post: peer_can_post(peer),
        });
    }

    state.peers.lock().await.extend(refs);
    state.contacts.lock().await.extend(contacts);
    Ok(items)
}

#[tauri::command]
pub async fn archive_chat(
    app: AppHandle,
    state: State<'_, TgState>,
    peer_id: String,
    archived: bool,
) -> Result<(), String> {
    let client = ensure_connected(&app, &state).await?;
    let peer_ref = peer_ref_for(&state, &peer_id).await?;
    let request = tl::functions::folders::EditPeerFolders {
        folder_peers: vec![tl::enums::InputFolderPeer::Peer(tl::types::InputFolderPeer {
            peer: peer_ref.into(),
            folder_id: if archived { 1 } else { 0 },
        })],
    };
    client
        .invoke(&request)
        .await
        .map_err(|err| friendly(err.to_string()))?;
    Ok(())
}

#[tauri::command]
pub async fn stories_feed(
    app: AppHandle,
    state: State<'_, TgState>,
) -> Result<Vec<StoryPeer>, String> {
    let client = ensure_connected(&app, &state).await?;
    let response = client
        .invoke(&tl::functions::stories::GetAllStories {
            next: false,
            hidden: false,
            state: None,
        })
        .await
        .map_err(|err| friendly(err.to_string()))?;

    let tl::enums::stories::AllStories::Stories(all) = response else {
        return Ok(Vec::new());
    };

    let (user_titles, chat_titles) = story_titles(&all.users, &all.chats);
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|value| value.as_secs() as i64)
        .unwrap_or(0);
    let mut result = Vec::new();

    for entry in all.peer_stories {
        let tl::enums::PeerStories::Stories(entry) = entry else {
            continue;
        };
        let peer_id = raw_peer_bare_id(&entry.peer);
        let stories: Vec<&tl::types::StoryItem> = entry
            .stories
            .iter()
            .filter_map(|item| match item {
                tl::enums::StoryItem::Item(story) if story.expire_date as i64 > now => Some(story),
                _ => None,
            })
            .map(|story| story.as_ref())
            .collect();
        if stories.is_empty() {
            continue;
        }
        let unread = entry
            .max_read_id
            .map(|max| stories.iter().any(|story| story.id > max))
            .unwrap_or(true);
        let out = stories.iter().all(|story| story.out);
        let title = user_titles
            .get(&peer_id)
            .or_else(|| chat_titles.get(&peer_id))
            .cloned()
            .unwrap_or_else(|| "История".to_string());

        result.push(StoryPeer {
            peer_id: peer_id.to_string(),
            title,
            count: stories.len() as i32,
            unread,
            out,
            premium: false,
        });
    }

    result.sort_by(|a, b| b.unread.cmp(&a.unread));
    Ok(result)
}

#[tauri::command]
pub async fn stories_list(
    app: AppHandle,
    state: State<'_, TgState>,
    peer_id: String,
) -> Result<Vec<StoryEntry>, String> {
    let client = ensure_connected(&app, &state).await?;
    let peer_ref = peer_ref_for(&state, &peer_id).await?;
    let response = client
        .invoke(&tl::functions::stories::GetPeerStories {
            peer: peer_ref.into(),
        })
        .await
        .map_err(|err| friendly(err.to_string()))?;

    let tl::enums::stories::PeerStories::Stories(value) = response else {
        return Ok(Vec::new());
    };
    let tl::enums::PeerStories::Stories(stories) = value.stories else {
        return Ok(Vec::new());
    };

    let mut entries: Vec<StoryEntry> = stories
        .stories
        .iter()
        .filter_map(story_entry)
        .collect();
    entries.sort_by_key(|entry| entry.date);
    Ok(entries)
}

#[tauri::command]
pub async fn story_media(
    app: AppHandle,
    state: State<'_, TgState>,
    peer_id: String,
    story_id: i32,
) -> Result<Option<String>, String> {
    let client = ensure_connected(&app, &state).await?;
    let peer_ref = peer_ref_for(&state, &peer_id).await?;
    let response = client
        .invoke(&tl::functions::stories::GetPeerStories {
            peer: peer_ref.into(),
        })
        .await
        .map_err(|err| friendly(err.to_string()))?;

    let tl::enums::stories::PeerStories::Stories(value) = response else {
        return Ok(None);
    };
    let tl::enums::PeerStories::Stories(stories) = value.stories else {
        return Ok(None);
    };
    let Some(story) = stories.stories.iter().find_map(|item| match item {
        tl::enums::StoryItem::Item(story) if story.id == story_id => Some(story),
        _ => None,
    }) else {
        return Ok(None);
    };
    let Some(media) = Media::from_raw(story.media.clone()) else {
        return Ok(None);
    };

    let path = media_dir(&app)?.join(format!(
        "story-{peer_id}-{story_id}.{}",
        media_ext(&media)
    ));
    if !std::fs::metadata(&path)
        .map(|meta| meta.len() > 0)
        .unwrap_or(false)
    {
        if path.exists() {
            let _ = std::fs::remove_file(&path);
        }
        client
            .download_media(&media, &path)
            .await
            .map_err(|err| friendly(err.to_string()))?;
    }
    Ok(Some(path.to_string_lossy().to_string()))
}

#[tauri::command]
pub async fn stories_read(
    app: AppHandle,
    state: State<'_, TgState>,
    peer_id: String,
    max_id: i32,
) -> Result<(), String> {
    let client = ensure_connected(&app, &state).await?;
    let peer_ref = peer_ref_for(&state, &peer_id).await?;
    let _ = client
        .invoke(&tl::functions::stories::ReadStories {
            peer: peer_ref.into(),
            max_id,
        })
        .await;
    Ok(())
}

#[allow(dead_code)]
pub fn load_initial_settings(app: &AppHandle) -> Settings {
    load_settings(app)
}
