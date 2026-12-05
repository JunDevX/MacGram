import type { AccentId, Prefs, Settings, TelegramTheme } from './types';

export type ResolvedTheme = 'light' | 'dark';

type AccentSide = {
  accent: string;
  ink: string;
  bubble: string;
  bubbleInk: string;
};

export type AccentSpec = {
  id: AccentId;
  label: string;
  swatch: string;
  light: AccentSide;
  dark: AccentSide;
};

export const ACCENTS: AccentSpec[] = [
  {
    id: 'green',
    label: 'Зелёная',
    swatch: '#4fae4e',
    light: { accent: '#3f9f47', ink: '#ffffff', bubble: '#e8fbdc', bubbleInk: '#1b2a17' },
    dark: { accent: '#6ec36e', ink: '#10240f', bubble: '#1f3b27', bubbleInk: '#e6f6e4' },
  },
  {
    id: 'blue',
    label: 'Синяя',
    swatch: '#3390ec',
    light: { accent: '#2b8ce6', ink: '#ffffff', bubble: '#dcf0ff', bubbleInk: '#102434' },
    dark: { accent: '#5aaaf0', ink: '#07182a', bubble: '#1d3550', bubbleInk: '#e3f1fd' },
  },
  {
    id: 'violet',
    label: 'Фиолетовая',
    swatch: '#8b5cf6',
    light: { accent: '#7a4ce0', ink: '#ffffff', bubble: '#eee7ff', bubbleInk: '#241a3d' },
    dark: { accent: '#a68bfb', ink: '#170f2c', bubble: '#33265a', bubbleInk: '#efeaff' },
  },
  {
    id: 'pink',
    label: 'Розовая',
    swatch: '#ec4899',
    light: { accent: '#e13c8b', ink: '#ffffff', bubble: '#ffe4f0', bubbleInk: '#38101f' },
    dark: { accent: '#f472b6', ink: '#2c0b1b', bubble: '#482037', bubbleInk: '#ffe6f2' },
  },
  {
    id: 'red',
    label: 'Красная',
    swatch: '#ef4444',
    light: { accent: '#dc3b3b', ink: '#ffffff', bubble: '#ffe4e2', bubbleInk: '#351110' },
    dark: { accent: '#f4796f', ink: '#2a0c0a', bubble: '#4a2320', bubbleInk: '#ffe7e4' },
  },
  {
    id: 'orange',
    label: 'Оранжевая',
    swatch: '#f97316',
    light: { accent: '#e26613', ink: '#ffffff', bubble: '#ffeadb', bubbleInk: '#331c0c' },
    dark: { accent: '#f79b52', ink: '#301603', bubble: '#4a2b16', bubbleInk: '#ffeddd' },
  },
  {
    id: 'teal',
    label: 'Бирюзовая',
    swatch: '#14b8a6',
    light: { accent: '#0f9e90', ink: '#ffffff', bubble: '#dbf8f3', bubbleInk: '#0d2724' },
    dark: { accent: '#48d1c0', ink: '#04231f', bubble: '#16413c', bubbleInk: '#dff8f4' },
  },
  {
    id: 'mono',
    label: 'Белая',
    swatch: '#d9dde3',
    light: { accent: '#23252a', ink: '#ffffff', bubble: '#eceef2', bubbleInk: '#1a1c20' },
    dark: { accent: '#f2f4f7', ink: '#101216', bubble: '#2c3038', bubbleInk: '#f4f6fa' },
  },
];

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

export function accentSpec(id: AccentId): AccentSpec {
  return ACCENTS.find((item) => item.id === id) ?? ACCENTS[0];
}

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

function rgba(hex: string, alpha: number): string {
  const value = (normalizeHex(hex) ?? '#000000').slice(1);
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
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

export function serializeTheme(theme: TelegramTheme): string {
  const lines = [`name: ${theme.name}`];
  for (const [key, value] of Object.entries(theme.colors)) lines.push(`${key}: ${value}`);
  return lines.join('\n');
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

export function accentVars(id: AccentId, resolved: ResolvedTheme): Record<string, string> {
  const side = accentSpec(id)[resolved];
  return {
    '--accent': side.accent,
    '--on-accent': side.ink,
    '--accent-soft': rgba(side.accent, resolved === 'dark' ? 0.22 : 0.14),
    '--accent-line': rgba(side.accent, resolved === 'dark' ? 0.45 : 0.32),
    '--bubble-out': side.bubble,
    '--bubble-out-text': side.bubbleInk,
    '--link': side.accent,
  };
}

export function applyTheme(settings: Settings | null, prefs: Prefs, systemDark: boolean): ResolvedTheme {
  const root = document.documentElement;
  const resolved = resolveTheme(settings, systemDark);
  root.dataset.theme = resolved;
  root.dataset.accent = prefs.accent;
  root.dataset.avatar = prefs.avatarShape;
  root.dataset.icons = prefs.iconShape ?? 'round';
  root.dataset.glass = prefs.liquidGlass === false ? 'off' : 'on';
  root.style.setProperty('--avatar-radius', `${prefs.avatarRadius ?? 50}%`);
  root.style.setProperty('--msg-scale', String(prefs.messageScale));
  for (const variable of APPLIED) root.style.removeProperty(variable);
  for (const [variable, value] of Object.entries(accentVars(prefs.accent, resolved))) {
    root.style.setProperty(variable, value);
  }
  for (const [variable, value] of Object.entries(themeVars(settings?.telegramTheme ?? null))) {
    root.style.setProperty(variable, value);
  }
  return resolved;
}
