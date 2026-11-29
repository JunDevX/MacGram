import type { ChatItem, FolderItem, MessageItem, PeerInfo, Settings } from './types';

const now = Math.floor(Date.now() / 1000);

const SETTINGS: Settings = {
  themeMode: 'system',
  telegramTheme: null,
  proxy: null,
  apiId: 2040,
  apiHash: '0123456789abcdef0123456789abcdef',
};

const CHATS: ChatItem[] = [
  {
    id: 'saved',
    title: 'Избранное',
    preview: 'Заметки и ссылки',
    date: now - 60 * 20,
    unread: 0,
    pinned: true,
    muted: false,
    kind: 'user',
    premium: false,
    verified: false,
    readOutbox: 0,
    online: false,
  },
  {
    id: 'tech',
    title: 'Технологии дня',
    preview: 'Компании на блогах выпустили новую…',
    date: now - 40,
    unread: 8,
    pinned: false,
    muted: false,
    kind: 'channel',
    premium: false,
    verified: true,
    readOutbox: 0,
    online: false,
    canPost: false,
  },
  {
    id: 'rust',
    title: 'Rust Weekly',
    preview: 'Свежий выпуск: tokio, Tauri и новые крейты',
    date: now - 60 * 60 * 5,
    unread: 388,
    pinned: false,
    muted: true,
    kind: 'channel',
    premium: false,
    verified: true,
    readOutbox: 0,
    online: false,
    canPost: false,
  },
  {
    id: 'design',
    title: 'Дизайн-заметки',
    preview: 'Liquid Glass в интерфейсах: что изменилось',
    date: now - 60 * 60 * 26,
    unread: 137,
    pinned: false,
    muted: true,
    kind: 'channel',
    premium: false,
    verified: true,
    readOutbox: 0,
    online: false,
    canPost: false,
  },
  {
    id: 'premium',
    title: 'Премиум-бот',
    preview: 'Оплатите счёт выше, чтобы получить доступ к…',
    date: now - 60 * 60 * 30,
    unread: 33,
    pinned: false,
    muted: false,
    kind: 'user',
    premium: false,
    verified: true,
    readOutbox: 0,
    online: true,
  },
];

const photo = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" width="720" height="420">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#6d4a33"/>
      <stop offset="0.55" stop-color="#4a3122"/>
      <stop offset="1" stop-color="#2d1d14"/>
    </linearGradient>
    <linearGradient id="glass" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#26362f"/>
      <stop offset="1" stop-color="#101a16"/>
    </linearGradient>
  </defs>
  <rect width="720" height="420" fill="url(#bg)"/>
  <rect x="120" y="70" width="480" height="330" rx="46" fill="#d9cbbd"/>
  <rect x="150" y="100" width="420" height="250" rx="34" fill="url(#glass)"/>
  <rect x="600" y="250" width="150" height="60" rx="14" fill="#cdc0b2"/>
  <g fill="#c9bcae">
    <rect x="610" y="262" width="10" height="36" rx="4"/>
    <rect x="628" y="262" width="10" height="36" rx="4"/>
    <rect x="646" y="262" width="10" height="36" rx="4"/>
    <rect x="664" y="262" width="10" height="36" rx="4"/>
  </g>
</svg>
`)}`;

const MESSAGES: MessageItem[] = [
  {
    id: 1,
    peerId: 'tech',
    text: 'Старый стиль, новые технологии\nСобрали восемь классных и современных ретро-гаджетов, которые появились в продаже за последние несколько месяцев.\n\nkod.example/retro-gadgets',
    date: now - 60 * 60 * 3,
    out: false,
    senderName: 'Технологии дня',
    media: { kind: 'photo', mime: 'image/svg+xml', name: 'retro.jpg' },
    service: false,
    buttons: [],
  },
  {
    id: 2,
    peerId: 'tech',
    text: 'Компании на блогах выпустили новую подборку, там много интересного.',
    date: now - 60 * 34,
    out: false,
    senderName: 'Технологии дня',
    media: null,
    service: false,
    buttons: [],
  },
];

const PEERS: Record<string, PeerInfo> = {
  tech: {
    id: 'tech',
    title: 'Технологии дня',
    kind: 'channel',
    about: 'Канал о технологиях, гаджетах и дизайне.',
    username: 'techday',
    participants: 385630,
    verified: true,
    canPost: false,
    isAdmin: false,
  },
  saved: { id: 'saved', title: 'Избранное', kind: 'user', canPost: true, isAdmin: false },
  rust: { id: 'rust', title: 'Rust Weekly', kind: 'channel', participants: 128400, canPost: false, isAdmin: false },
  design: { id: 'design', title: 'Дизайн-заметки', kind: 'channel', participants: 94200, canPost: false, isAdmin: false },
  premium: { id: 'premium', title: 'Премиум-бот', kind: 'user', premium: false, canPost: true, isAdmin: false },
};

const listeners = new Map<number, (payload: unknown) => void>();
let nextId = 1;

function transformCallback(callback: (payload: unknown) => void, _once?: boolean): number {
  const id = nextId++;
  listeners.set(id, callback);
  return id;
}

function argsOf<T>(data: unknown): T {
  return (data ?? {}) as T;
}

export function installDevMock() {
  const internals = {
    transformCallback,
    unregisterCallback: (id: number) => {
      listeners.delete(id);
    },
    convertFileSrc: (path: string) => path,
    invoke: async (cmd: string, rawArgs?: unknown): Promise<unknown> => {
      const args = argsOf<Record<string, unknown>>(rawArgs);
      switch (cmd) {
        case 'app_info':
          return { version: '0.0.7', build: 'DEV PREVIEW', platform: 'web' };
        case 'settings_get':
          return SETTINGS;
        case 'save_settings':
          return args.settings ?? SETTINGS;
        case 'auth_state':
          return {
            status: 'ready',
            profile: { id: 'me', name: 'Дамир', username: 'damir', phone: '+7 999 000-00-00', premium: false },
          };
        case 'update_check':
          return { available: false };
        case 'update_install':
          return { status: 'opened' };
        case 'list_chats':
          return CHATS;
        case 'list_folders':
          return [] as FolderItem[];
        case 'list_messages':
          return MESSAGES;
        case 'peer_info':
          return PEERS[String(args.peerId)] ?? PEERS.tech;
        case 'avatar':
          return null;
        case 'sticker_packs':
          return [];
        case 'media_url':
          return photo;
        case 'mark_read':
        case 'open_media':
        case 'open_url':
        case 'window_minimize':
        case 'window_toggle_maximize':
        case 'window_close':
          return null;
        case 'send_message': {
          const message: MessageItem = {
            id: MESSAGES.length + 1,
            peerId: String(args.peerId),
            text: String(args.text ?? ''),
            date: Math.floor(Date.now() / 1000),
            out: true,
            senderName: 'Вы',
            media: null,
            service: false,
            buttons: [],
          };
          MESSAGES.push(message);
          return message;
        }
        case 'plugin:event|listen':
          return nextId;
        case 'plugin:event|unlisten':
          return null;
        default:
          return null;
      }
    },
  };

  (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = internals;
  (window as unknown as Record<string, unknown>).__TAURI_EVENT_PLUGIN_INTERNALS__ = {
    unregisterListener: () => undefined,
  };
}
