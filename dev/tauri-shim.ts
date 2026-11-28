import type { PremiumPack } from './rich';

type Handlers = Record<string, (args: any) => Promise<unknown> | unknown>;

const handlers: Handlers = {
  app_info: () => ({ version: '0.0.0-dev', build: 'DEV · браузер', platform: navigator.platform }),
  open_url: (args) => {
    window.open(args.url, '_blank', 'noopener');
    return true;
  },
  window_minimize: () => undefined,
  window_toggle_maximize: () => undefined,
  window_close: () => undefined,
  settings_get: () => ({
    themeMode: 'system',
    telegramTheme: null,
    proxy: null,
    apiId: 0,
    apiHash: '',
  }),
  save_settings: (args) => args.settings,
  auth_state: () => ({ status: 'ready', profile: DEMO_PROFILE }),
  login: () => ({ status: 'code', hint: 'Демо-режим: полноценный вход доступен в настольной версии' }),
  submit_code: () => ({ status: 'error', error: 'Демо-режим: этот код не подойдёт. Запустите настольную сборку.' }),
  submit_password: () => ({ status: 'error', error: 'Демо-режим без облачного пароля' }),
  logout: () => ({ status: 'idle' }),
  list_chats: () => DEMO_CHATS,
  list_folders: () => [],
  avatar: () => null,
  list_messages: () => DEMO_MESSAGES,
  send_message: (args) => ({ ...DEMO_MESSAGES[DEMO_MESSAGES.length - 1], text: args.text, id: Date.now() }),
  send_media: () => DEMO_MESSAGES[DEMO_MESSAGES.length - 1],
  mark_read: () => undefined,
  click_button: () => '',
  peer_info: (args) => {
    const chat = DEMO_CHATS.find((item) => item.id === args.peerId);
    const admin = new URLSearchParams(location.search).get('admin') === '1';
    return {
      id: args.peerId,
      title: chat?.title ?? null,
      kind: chat?.kind ?? 'user',
      about:
        chat?.kind === 'channel'
          ? 'Здесь пишем о дизайне, коде и людях, которые делают продукты. Ссылки: https://t.me/durov и @telegram.'
          : chat?.kind === 'user'
            ? 'Дизайнер интерфейсов. Люблю тёмные темы и аккуратные скругления.'
            : 'Группа команды MacGram. Обсуждаем релизы, тексты и скриншоты.',
      username: chat?.username ?? null,
      participants: chat?.kind === 'user' ? null : 385630,
      online: chat?.kind === 'group' ? 214 : null,
      admins: chat?.kind === 'user' ? null : 8,
      banned: chat?.kind === 'user' ? null : 0,
      premium: Boolean(chat?.premium),
      verified: Boolean(chat?.verified),
      scam: false,
      fake: false,
      canPost: chat?.canPost ?? true,
      isAdmin: admin && chat?.kind === 'channel',
      linkedTitle: chat?.kind === 'channel' ? 'Обсуждение канала' : null,
      linkedId: null,
      targetMessage: null,
    };
  },
  sticker_packs: () => [
    { id: 'animals', title: 'GitHub Octocats', kind: 'emoji', count: 24 },
    { id: 'durov', title: 'Durov Emoji', kind: 'emoji', count: 18 },
    { id: 'kod', title: 'Код Дорова', kind: 'sticker', count: 12 },
  ],
  send_reaction: () => undefined,
  media_url: () => null,
  open_media: () => ({ ok: false, error: 'Демо-режим' }),
  update_check: () => ({ available: false }),
  update_install: () => ({ status: 'error', error: 'Демо-режим' }),
};

export async function invoke<T>(_command: string, _args?: Record<string, unknown>): Promise<T> {
  const handler = handlers[_command];
  if (!handler) throw new Error(`Команда ${_command} недоступна в демо-режиме`);
  return (await handler(_args ?? {})) as T;
}

export async function listen<T>(_event: string, _cb: (event: { payload: T }) => void): Promise<() => void> {
  return () => undefined;
}

export function convertFileSrc(path: string): string {
  return path;
}

const now = Math.floor(Date.now() / 1000);
const day = 86400;

export const DEMO_PROFILE = {
  id: '100200300',
  name: 'Алексей Волков',
  username: 'alex_volkov',
  phone: '+7 999 123-45-67',
  premium: false,
};

export const DEMO_CHATS: any[] = [
  {
    id: '1',
    title: 'Код Дорова',
    preview: 'Компании на kod.ru — встреча 🔥',
    date: now - 60,
    unread: 2,
    pinned: true,
    muted: false,
    kind: 'channel',
    premium: false,
    verified: true,
    readOutbox: 0,
    username: 'kod_dorova',
    online: false,
    canPost: false,
  },
  {
    id: '2',
    title: 'Telegram',
    preview: 'Ваш код подтверждения: 00000',
    date: now - 1800,
    unread: 0,
    pinned: false,
    muted: false,
    kind: 'user',
    premium: false,
    verified: true,
    readOutbox: 0,
    username: 'telegram',
    online: true,
    canPost: true,
  },
  {
    id: '3',
    title: 'Аня Морозова',
    preview: 'Скинула файл с макетом, посмотри пожалуйста',
    date: now - 900,
    unread: 5,
    pinned: false,
    muted: false,
    kind: 'user',
    premium: true,
    verified: false,
    readOutbox: 0,
    username: 'anya',
    online: true,
    canPost: true,
  },
  {
    id: '4',
    title: 'MacGram Design',
    preview: 'Паша: давайте вернём градиенты в шапку',
    date: now - 4000,
    unread: 0,
    pinned: false,
    muted: false,
    kind: 'group',
    premium: false,
    verified: false,
    readOutbox: 0,
    username: null,
    online: false,
    canPost: true,
  },
  {
    id: '5',
    title: 'Premium Bot',
    preview: 'Оплатите счёт выше, чтобы получить доступ',
    date: now - 90000,
    unread: 14,
    pinned: false,
    muted: true,
    kind: 'user',
    premium: false,
    verified: true,
    readOutbox: 0,
    username: 'premium',
    online: false,
    canPost: true,
  },
  {
    id: '6',
    title: 'Друзья',
    preview: 'Денис: го в субботу',
    date: now - 6 * day,
    unread: 0,
    pinned: false,
    muted: false,
    kind: 'group',
    premium: false,
    verified: false,
    readOutbox: 0,
    username: null,
    online: false,
    canPost: true,
  },
];

export const DEMO_MESSAGES: any[] = [
  {
    id: 1,
    peerId: '1',
    text: 'Привет! Как тебе новый дизайн клиента?',
    date: now - day - 7200,
    out: false,
    senderName: 'Аня',
    media: null,
    service: false,
    buttons: [],
  },
  {
    id: 2,
    peerId: '1',
    text: 'Стало заметно чище, особенно панель чатов',
    date: now - day - 7100,
    out: true,
    senderName: '',
    media: null,
    service: false,
    buttons: [],
  },
  {
    id: 3,
    peerId: '1',
    text: 'Ссылки теперь работают: https://t.me/telegram и @durov',
    date: now - 3600,
    out: false,
    senderName: 'Аня',
    media: null,
    service: false,
    buttons: [],
  },
  {
    id: 4,
    peerId: '1',
    text: 'И эмодзи 🔥✨🎉',
    date: now - 3500,
    out: false,
    senderName: 'Аня',
    media: null,
    service: false,
    buttons: [],
  },
  {
    id: 5,
    peerId: '1',
    text: 'Проверяй, показывает ли превью ссылки в скруглённом пузыре',
    date: now - 3500,
    out: true,
    senderName: '',
    media: null,
    service: false,
    buttons: [],
  },
];

export const _premiumPacks: PremiumPack[] = [];
