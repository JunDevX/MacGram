export type ThemeMode = 'system' | 'light' | 'dark';

export type AccentId = 'green' | 'blue' | 'violet' | 'pink' | 'red' | 'orange' | 'teal' | 'mono';

export type AvatarShape = 'round' | 'squircle';

export type IconShape = 'round' | 'squircle';

export type NavTab = 'chats' | 'profile' | 'settings';

export type Section = NavTab | 'theme';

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

export type Prefs = {
  accent: AccentId;
  avatarShape: AvatarShape;
  avatarRadius: number;
  iconShape: IconShape;
  liquidGlass: boolean;
  showStories: boolean;
  messageScale: number;
  navOrder: NavTab[];
  navHidden: NavTab[];
  bio: string;
  notifications: boolean;
  sounds: boolean;
  previews: boolean;
  readReceipts: boolean;
  onlineVisible: boolean;
  autoDownloadPhotos: boolean;
  hideMutedInUnread: boolean;
  quietHours: boolean;
  animatedStickers: boolean;
  largeEmoji: boolean;
  saveDrafts: boolean;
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
  username?: string | null;
  online?: boolean;
  canPost?: boolean;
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

export type BotButtonKind = 'callback' | 'url' | 'webapp' | 'copy' | 'text' | 'disabled';

export type BotButton = {
  text: string;
  url?: string | null;
  data?: string | null;
  kind?: BotButtonKind;
};

export type GiftInfo = {
  title: string;
  subtitle?: string | null;
  stars?: number | null;
  unique?: boolean;
  upgraded?: boolean;
  limited?: boolean;
  number?: number | null;
  hasSticker?: boolean;
  slug?: string | null;
  model?: string | null;
  pattern?: string | null;
  backdrop?: string | null;
  rarity?: string | null;
  centerColor?: number | null;
  edgeColor?: number | null;
  textColor?: number | null;
};

export type MessageEntityKind =
  | 'bold'
  | 'italic'
  | 'underline'
  | 'strike'
  | 'spoiler'
  | 'code'
  | 'pre'
  | 'blockquote'
  | 'textUrl'
  | 'url'
  | 'mention'
  | 'hashtag';

export type MessageEntity = {
  kind: MessageEntityKind | string;
  offset: number;
  length: number;
  url?: string | null;
  language?: string | null;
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
  keyboard?: BotButton[][] | null;
  gift?: GiftInfo | null;
  entities?: MessageEntity[];
};

export type StoryPeer = {
  peerId: string;
  title: string;
  count: number;
  unread: boolean;
  out: boolean;
  premium: boolean;
};

export type StoryEntry = {
  id: number;
  date: number;
  expire: number;
  caption: string;
  kind: string;
  out: boolean;
};

export type PeerInfo = {
  id: string;
  title?: string | null;
  kind: ChatKind;
  about?: string | null;
  username?: string | null;
  participants?: number | null;
  online?: number | null;
  admins?: number | null;
  banned?: number | null;
  premium?: boolean;
  verified?: boolean;
  scam?: boolean;
  fake?: boolean;
  canPost: boolean;
  isAdmin: boolean;
  linkedTitle?: string | null;
  linkedId?: string | null;
  targetMessage?: number | null;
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
