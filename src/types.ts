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
  verified: boolean;
  readOutbox: number;
};

export type FolderItem = {
  id: number;
  title: string;
  emoticon?: string | null;
  contacts: boolean;
  nonContacts: boolean;
  groups: boolean;
  broadcasts: boolean;
  bots: boolean;
  excludeMuted: boolean;
  excludeRead: boolean;
  includePeers: string[];
  excludePeers: string[];
};

export type ReadReceipt = {
  peerId: string;
  maxId: number;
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

export type BotButton = {
  text: string;
  url?: string | null;
  data?: string | null;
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
  buttons: BotButton[][];
};

export type Section = 'chats' | 'settings' | 'profile';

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
