import type { Settings, TelegramTheme } from './types';

export type ResolvedTheme = 'light' | 'dark';

const TELEGRAM_MAP: Record<string, string[]> = {
  '--bg': ['windowBg'],
  '--sidebar': ['sideBarBg', 'dialogsBg'],
  '--panel': ['windowBg', 'dialogsBg'],
  '--panel-solid': ['windowBg'],
  '--text': ['windowFg', 'dialogsTextFg', 'historyTextInFg'],
  '--text-2': ['windowSubTextFg', 'dialogsTextFgService', 'historyTextInFg'],
  '--line': ['windowBgr', 'dialogsBgOver'],
  '--accent': ['windowActiveTextFg', 'activeButtonBg', 'dialogsUnreadBg'],
  '--bubble-in': ['msgInBg', 'msgInBgSelected'],
  '--bubble-in-text': ['msgInFg', 'msgInFgSelected'],
  '--bubble-out': ['msgOutBg', 'msgOutBgSelected'],
  '--bubble-out-text': ['msgOutFg', 'msgOutFgSelected'],
  '--chat-bg': ['chatBg', 'windowBg'],
  '--composer-bg': ['msgComposeBg', 'windowBg'],
};

const APPLIED = Object.keys(TELEGRAM_MAP);

function normalizeHex(value: string): string | null {
  const raw = value.trim().replace(/^#/, '');
  if (/^[0-9a-f]{6}$/i.test(raw)) return `#${raw}`;
  if (/^[0-9a-f]{8}$/i.test(raw)) return `#${raw.slice(0, 6)}`;
  if (/^[0-9a-f]{3}$/i.test(raw)) return `#${raw[0]}${raw[0]}${raw[1]}${raw[1]}${raw[2]}${raw[2]}`;
  return null;
}

function luminance(hex: string): number {
  const normalized = normalizeHex(hex) ?? '#ffffff';
  const value = normalized.slice(1);
  const channels = [0, 2, 4].map((offset) => parseInt(value.slice(offset, offset + 2), 16) / 255);
  const linear = channels.map((channel) =>
    channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function decodeBase64Url(input: string): string | null {
  try {
    const base64 = input.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(input.length / 4) * 4, '=');
    return atob(base64);
  } catch {
    return null;
  }
}

export function parseTelegramTheme(input: string): TelegramTheme | null {
  let text = input.trim();
  if (!text) return null;

  const link = text.match(/^tg:\/\/theme\/(.+)$/i);
  if (link) text = link[1].replace(/^#/, '');
  if (!text.includes(':') && /^[A-Za-z0-9\-_=+/]+$/.test(text)) {
    text = decodeBase64Url(text) ?? text;
  }

  const colors: Record<string, string> = {};
  for (const line of text.split(/[\r\n;]+/)) {
    const match = line.match(/^\s*([A-Za-z0-9_]+)\s*:\s*(#[0-9a-fA-F]{3,8})\s*$/);
    if (!match) continue;
    const color = normalizeHex(match[2]);
    if (color) colors[match[1]] = color;
  }
  if (!Object.keys(colors).length) return null;

  const name = text.match(/^\s*(?:name|themeName)\s*:\s*(.+)$/im)?.[1]?.trim() || 'Тема Telegram';
  return { name, colors };
}

export function resolveTheme(settings: Settings | null, systemDark: boolean): ResolvedTheme {
  const custom = settings?.telegramTheme;
  if (custom) {
    const background = custom.colors.windowBg ?? custom.colors.dialogsBg ?? custom.colors.chatBg;
    if (background) return luminance(background) < 0.45 ? 'dark' : 'light';
  }
  const mode = settings?.themeMode ?? 'system';
  if (mode === 'system') return systemDark ? 'dark' : 'light';
  return mode;
}

export function themeVars(theme: TelegramTheme | null): Record<string, string> {
  const vars: Record<string, string> = {};
  if (!theme) return vars;
  for (const [variable, keys] of Object.entries(TELEGRAM_MAP)) {
    const value = keys.map((key) => theme.colors[key]).find(Boolean);
    if (value) vars[variable] = value;
  }
  return vars;
}

export function applyTheme(settings: Settings | null, systemDark: boolean): ResolvedTheme {
  const root = document.documentElement;
  const resolved = resolveTheme(settings, systemDark);
  root.dataset.theme = resolved;
  for (const variable of APPLIED) root.style.removeProperty(variable);
  for (const [variable, value] of Object.entries(themeVars(settings?.telegramTheme ?? null))) {
    root.style.setProperty(variable, value);
  }
  return resolved;
}
