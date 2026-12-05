import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type {
  AppInfo,
  AuthState,
  ChatItem,
  FolderItem,
  InstallResult,
  MessageEntity,
  MessageItem,
  OpenResult,
  PeerInfo,
  ReadReceipt,
  Settings,
  StoryEntry,
  StoryPeer,
  UpdateInfo,
  UpdateProgress,
} from './types';
import type { PremiumPack } from './rich';

export const api = {
  app: {
    info: () => invoke<AppInfo>('app_info'),
    openExternal: (url: string) => invoke<boolean>('open_url', { url }),
    openMiniApp: (url: string, title?: string) => invoke<boolean>('open_miniapp', { url, title }),
    takeProxyLink: () => invoke<string | null>('take_proxy_link'),
    onProxyLink: (handler: (url: string) => void) =>
      listen<string>('proxy-link', (event) => handler(event.payload)),
  },
  win: {
    minimize: () => invoke<void>('window_minimize'),
    toggleMaximize: () => invoke<void>('window_toggle_maximize'),
    close: () => invoke<void>('window_close'),
  },
  auth: {
    state: () => invoke<AuthState>('auth_state'),
    login: (phone: string, apiId: number, apiHash: string) =>
      invoke<AuthState>('login', { phone, apiId, apiHash }),
    code: (code: string) => invoke<AuthState>('submit_code', { code }),
    password: (password: string) => invoke<AuthState>('submit_password', { password }),
    logout: () => invoke<AuthState>('logout'),
  },
  chats: {
    list: () => invoke<ChatItem[]>('list_chats'),
    archived: () => invoke<ChatItem[]>('list_archived'),
    archive: (peerId: string, archived: boolean) =>
      invoke<void>('archive_chat', { peerId, archived }),
    folders: () => invoke<FolderItem[]>('list_folders'),
    avatar: (peerId: string) => invoke<string | null>('avatar', { peerId }),
  },
  messages: {
    list: (peerId: string, offsetId = 0) => invoke<MessageItem[]>('list_messages', { peerId, offsetId }),
    send: (peerId: string, text: string, options?: { entities?: MessageEntity[]; replyTo?: number | null }) =>
      invoke<MessageItem>('send_message', {
        peerId,
        text,
        entities: options?.entities ?? null,
        replyTo: options?.replyTo ?? null,
      }),
    edit: (peerId: string, messageId: number, text: string, entities?: MessageEntity[]) =>
      invoke<MessageItem>('edit_message', { peerId, messageId, text, entities: entities ?? null }),
    delete: (peerId: string, messageId: number) =>
      invoke<void>('delete_message', { peerId, messageId }),
    forward: (peerId: string, targetId: string, messageId: number) =>
      invoke<MessageItem>('forward_message', { peerId, targetId, messageId }),
    pin: (peerId: string, messageId: number) => invoke<void>('pin_message', { peerId, messageId }),
    typing: (peerId: string) => invoke<void>('send_typing', { peerId }),
    sendMedia: (peerId: string, path: string) => invoke<MessageItem>('send_media', { peerId, path }),
    read: (peerId: string) => invoke<void>('mark_read', { peerId }),
    callback: (peerId: string, messageId: number, data: string) =>
      invoke<string>('click_button', { peerId, messageId, data }),
    onNew: (callback: (message: MessageItem) => void) =>
      listen<MessageItem>('tg-message', (event) => callback(event.payload)),
    onRead: (callback: (receipt: ReadReceipt) => void) =>
      listen<ReadReceipt>('tg-read', (event) => callback(event.payload)),
    onStatus: (callback: (status: string) => void) => listen<string>('tg-status', (event) => callback(event.payload)),
  },
  stories: {
    feed: () => invoke<StoryPeer[]>('stories_feed'),
    list: (peerId: string) => invoke<StoryEntry[]>('stories_list', { peerId }),
    media: (peerId: string, storyId: number) =>
      invoke<string | null>('story_media', { peerId, storyId }),
    read: (peerId: string, maxId: number) => invoke<void>('stories_read', { peerId, maxId }),
  },
  media: {
    url: (peerId: string, id: number) => invoke<string | null>('media_url', { peerId, messageId: id }),
    open: (peerId: string, id: number) => invoke<OpenResult>('open_media', { peerId, messageId: id }),
    src: (path: string) => convertFileSrc(path),
  },
  gifts: {
    media: (peerId: string, id: number) => invoke<string | null>('gift_media', { peerId, messageId: id }),
  },
  misc: {
    packs: () => invoke<PremiumPack[]>('sticker_packs'),
  },
  settings: {
    get: () => invoke<Settings>('settings_get'),
    save: (settings: Settings) => invoke<Settings>('save_settings', { settings }),
  },
  update: {
    check: () => invoke<UpdateInfo>('update_check'),
    install: () => invoke<InstallResult>('update_install'),
    onProgress: (callback: (progress: UpdateProgress) => void) =>
      listen<UpdateProgress>('update-progress', (event) => callback(event.payload)),
  },
};

export function formatTime(seconds: number): string {
  if (!seconds) return '';
  return new Date(seconds * 1000).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

export function formatDay(seconds: number): string {
  const date = new Date(seconds * 1000);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const target = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diff = Math.round((today - target) / 86_400_000);
  if (diff === 0) return 'Сегодня';
  if (diff === 1) return 'Вчера';
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
}

export function formatListDate(seconds: number): string {
  if (!seconds) return '';
  const date = new Date(seconds * 1000);
  const now = new Date();
  if (date.toDateString() === now.toDateString()) return formatTime(seconds);
  const diff = (now.getTime() - date.getTime()) / 86_400_000;
  if (diff < 7) return date.toLocaleDateString('ru-RU', { weekday: 'short' });
  return date.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' });
}

export function formatSize(bytes?: number): string {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} КБ`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} МБ`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} ГБ`;
}
