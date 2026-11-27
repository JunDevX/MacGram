export type ThemeMode = 'system' | 'light' | 'dark';

export type TelegramTheme = {
  name: string;
  colors: Record<string, string>;
};

export type ProxyConfig = {
  type: 'socks5' | 'mtproxy';
  host: string;
  port: number;
  username?: string;
  password?: string;
  secret?: string;
};

export type Settings = {
  themeMode: ThemeMode;
  telegramTheme: TelegramTheme | null;
  proxy: ProxyConfig | null;
  apiId: number;
  apiHash: string;
};

export type Profile = {
  id: string;
  name: string;
  username?: string;
  phone?: string;
  premium: boolean;
};

export type AuthStatus = 'loading' | 'idle' | 'code' | 'password' | 'ready' | 'error';

export type AuthState = {
  status: AuthStatus;
  profile?: Profile;
  error?: string;
  hint?: string;
};

export type ChatKind = 'user' | 'group' | 'channel';

export type ChatItem = {
  id: string;
  title: string;
  preview: string;
  date: number;
  unread: number;
  pinned: boolean;
  muted: boolean;
  kind: ChatKind;
  premium: boolean;
};

export type MediaKind =
  | 'photo'
  | 'sticker'
  | 'video'
  | 'gif'
  | 'audio'
  | 'voice'
  | 'document'
  | 'geo'
  | 'contact'
  | 'poll';

export type MediaInfo = {
  kind: MediaKind;
  mime?: string;
  name?: string;
  size?: number;
};

export type MessageItem = {
  id: number;
  peerId: string;
  text: string;
  date: number;
  out: boolean;
  senderName: string;
  media: MediaInfo | null;
  service: boolean;
};

export type UpdateInfo = {
  available: boolean;
  version?: string;
  name?: string;
  notes?: string;
  htmlUrl?: string;
  publishedAt?: string;
};

export type UpdateProgress = {
  received: number;
  total: number;
  percent: number;
};

export type InstallResult = {
  status: 'opened' | 'external' | 'error';
  path?: string;
  error?: string;
};

export type OpenResult = {
  ok: boolean;
  error?: string;
};

export type AppInfo = {
  version: string;
  build: string;
  platform: string;
};
