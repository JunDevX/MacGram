use serde::{Deserialize, Serialize};

pub const APP_BUILD: &str = "0.0.8";
pub const REPO_URL: &str = "https://github.com/JunDevX/MacGram";
pub const REPO_API: &str = "https://api.github.com/repos/JunDevX/MacGram/releases?per_page=10";
pub const DEFAULT_API_ID: i32 = 33030481;
pub const DEFAULT_API_HASH: &str = "e14eea25fa78e5e2f5b46b2cab19d634";

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub version: String,
    pub build: String,
    pub platform: String,
}

#[derive(Serialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct Profile {
    pub id: String,
    pub name: String,
    pub username: Option<String>,
    pub phone: Option<String>,
    pub premium: bool,
}

#[derive(Serialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct AuthState {
    pub status: String,
    pub profile: Option<Profile>,
    pub error: Option<String>,
    pub hint: Option<String>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ChatItem {
    pub id: String,
    pub title: String,
    pub preview: String,
    pub date: i64,
    pub unread: i32,
    pub pinned: bool,
    pub muted: bool,
    pub kind: String,
    pub premium: bool,
    pub verified: bool,
    pub read_outbox: i32,
    pub username: Option<String>,
    pub online: bool,
    pub can_post: bool,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct PeerInfo {
    pub id: String,
    pub title: Option<String>,
    pub kind: String,
    pub about: Option<String>,
    pub username: Option<String>,
    pub participants: Option<i64>,
    pub online: Option<i64>,
    pub admins: Option<i64>,
    pub banned: Option<i64>,
    pub premium: bool,
    pub verified: bool,
    pub scam: bool,
    pub fake: bool,
    pub can_post: bool,
    pub is_admin: bool,
    pub linked_title: Option<String>,
    pub linked_id: Option<String>,
    pub target_message: Option<i32>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct StickerPack {
    pub id: String,
    pub title: String,
    pub kind: String,
    pub count: i32,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct FolderItem {
    pub id: i32,
    pub title: String,
    pub emoticon: Option<String>,
    pub contacts: bool,
    pub non_contacts: bool,
    pub groups: bool,
    pub broadcasts: bool,
    pub bots: bool,
    pub exclude_muted: bool,
    pub exclude_read: bool,
    pub include_peers: Vec<String>,
    pub exclude_peers: Vec<String>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ReadReceipt {
    pub peer_id: String,
    pub max_id: i32,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct BotButton {
    pub text: String,
    pub url: Option<String>,
    pub data: Option<String>,
    pub kind: String,
}

#[derive(Serialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct GiftInfo {
    pub title: String,
    pub subtitle: Option<String>,
    pub stars: Option<i64>,
    pub unique: bool,
    pub upgraded: bool,
    pub limited: bool,
    pub number: Option<i32>,
    pub has_sticker: bool,
    pub slug: Option<String>,
    pub model: Option<String>,
    pub pattern: Option<String>,
    pub backdrop: Option<String>,
    pub rarity: Option<String>,
    pub center_color: Option<i64>,
    pub edge_color: Option<i64>,
    pub text_color: Option<i64>,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct MessageEntityInput {
    pub kind: String,
    pub offset: i32,
    pub length: i32,
    pub url: Option<String>,
    pub language: Option<String>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct MessageEntityInfo {
    pub kind: String,
    pub offset: i32,
    pub length: i32,
    pub url: Option<String>,
    pub language: Option<String>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct StoryPeer {
    pub peer_id: String,
    pub title: String,
    pub count: i32,
    pub unread: bool,
    pub out: bool,
    pub premium: bool,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct StoryEntry {
    pub id: i32,
    pub date: i64,
    pub expire: i64,
    pub caption: String,
    pub kind: String,
    pub out: bool,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct MediaInfo {
    pub kind: String,
    pub mime: Option<String>,
    pub name: Option<String>,
    pub size: Option<u64>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct MessageItem {
    pub id: i32,
    pub peer_id: String,
    pub text: String,
    pub date: i64,
    pub out: bool,
    pub sender_name: String,
    pub media: Option<MediaInfo>,
    pub service: bool,
    pub buttons: Vec<Vec<BotButton>>,
    pub keyboard: Option<Vec<Vec<BotButton>>>,
    pub gift: Option<GiftInfo>,
    pub entities: Vec<MessageEntityInfo>,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ProxyConfig {
    #[serde(rename = "type")]
    pub kind: String,
    pub host: String,
    pub port: u16,
    pub username: Option<String>,
    pub password: Option<String>,
    pub secret: Option<String>,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    pub theme_mode: String,
    pub telegram_theme: Option<serde_json::Value>,
    pub proxy: Option<ProxyConfig>,
    pub api_id: i32,
    pub api_hash: String,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            theme_mode: "system".to_string(),
            telegram_theme: None,
            proxy: None,
            api_id: DEFAULT_API_ID,
            api_hash: DEFAULT_API_HASH.to_string(),
        }
    }
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub available: bool,
    pub version: Option<String>,
    pub name: Option<String>,
    pub notes: Option<String>,
    pub html_url: Option<String>,
    pub published_at: Option<String>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct UpdateProgress {
    pub received: u64,
    pub total: u64,
    pub percent: u32,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct InstallResult {
    pub status: String,
    pub path: Option<String>,
    pub error: Option<String>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct OpenResult {
    pub ok: bool,
    pub error: Option<String>,
}
