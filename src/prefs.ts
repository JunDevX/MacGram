import { useSyncExternalStore } from 'react';
import type { NavTab, Prefs } from './types';

export const NAV_TABS: NavTab[] = ['chats', 'profile', 'settings'];

export const DEFAULT_PREFS: Prefs = {
  accent: 'green',
  avatarShape: 'round',
  avatarRadius: 50,
  iconShape: 'round',
  liquidGlass: true,
  showStories: true,
  messageScale: 1,
  navOrder: ['chats', 'profile', 'settings'],
  navHidden: [],
  bio: '',
  notifications: true,
  sounds: true,
  previews: true,
  readReceipts: true,
  onlineVisible: true,
  autoDownloadPhotos: true,
  hideMutedInUnread: true,
  quietHours: false,
  animatedStickers: true,
  largeEmoji: true,
  saveDrafts: true,
};

const KEY = 'macgram.prefs.v2';

function sanitize(raw: unknown): Prefs {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_PREFS };
  const value = raw as Partial<Prefs>;
  const order = Array.isArray(value.navOrder)
    ? NAV_TABS.filter((tab) => value.navOrder?.includes(tab))
    : [...DEFAULT_PREFS.navOrder];
  for (const tab of NAV_TABS) if (!order.includes(tab)) order.push(tab);
  const hidden = Array.isArray(value.navHidden)
    ? value.navHidden.filter((tab): tab is NavTab => NAV_TABS.includes(tab as NavTab))
    : [];
  return {
    ...DEFAULT_PREFS,
    ...value,
    iconShape: value.iconShape === 'squircle' ? 'squircle' : DEFAULT_PREFS.iconShape,
    liquidGlass: value.liquidGlass !== false,
    navOrder: order,
    navHidden: hidden,
    messageScale:
      typeof value.messageScale === 'number'
        ? Math.min(1.25, Math.max(0.85, value.messageScale))
        : DEFAULT_PREFS.messageScale,
    avatarRadius:
      typeof value.avatarRadius === 'number'
        ? Math.min(50, Math.max(0, Math.round(value.avatarRadius)))
        : DEFAULT_PREFS.avatarRadius,
  };
}

function read(): Prefs {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? sanitize(JSON.parse(raw)) : { ...DEFAULT_PREFS };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

let current = read();
const listeners = new Set<() => void>();

export function getPrefs(): Prefs {
  return current;
}

export function setPrefs(patch: Partial<Prefs>) {
  current = sanitize({ ...current, ...patch });
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* локальное хранилище может быть недоступно */
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function usePrefs(): Prefs {
  return useSyncExternalStore(subscribe, getPrefs, getPrefs);
}
