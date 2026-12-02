import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type {
  AppInfo,
  AuthState,
  ChatItem,
  FolderItem,
  InstallResult,
  MessageItem,
  OpenResult,
  PeerInfo,
  ReadReceipt,
  Settings,
  UpdateInfo,
  UpdateProgress,
} from './types';
import type { PremiumPack } from './rich';

export const api = {
  app: {
    info: () => invoke<AppInfo>('app_info'),
    openExternal: (url: string) => invoke<boolean>('open_url', { url }),
    openMiniApp: (url: string, title?: string) => invoke<boolean>('open_miniapp', { url, title }),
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
    folders: () => invoke<FolderItem[]>('list_folders'),
    avatar: (peerId: string) => invoke<string | null>('avatar', { peerId }),
  },
  messages: {
    list: (peerId: string, offsetId = 0) => invoke<MessageItem[]>('list_messages', { peerId, offsetId }),
    send: (peerId: string, text: string) => invoke<MessageItem>('send_message', { peerId, text }),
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
