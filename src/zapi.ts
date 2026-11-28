import { useSyncExternalStore } from 'react';
import type { MessageItem } from './types';

type Record = { days: string[] };

const KEY = 'macgram.zapi.v1';
const MAX_DAYS = 60;

function dayKey(seconds: number): string {
  const date = new Date(seconds * 1000);
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function todayKey(): string {
  return dayKey(Date.now() / 1000);
}

function shiftDay(key: string, delta: number): string {
  const [year, month, day] = key.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + delta);
  return dayKey(date.getTime() / 1000);
}

function load(): globalThis.Record<string, Record> {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as globalThis.Record<string, Record>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

let data = load();
let version = 0;
const listeners = new Set<() => void>();

function commit() {
  version += 1;
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    /* ignore */
  }
  for (const listener of listeners) listener();
}

function addDays(peerId: string, days: string[]) {
  if (!days.length) return false;
  const entry = data[peerId] ?? { days: [] };
  const known = new Set(entry.days);
  let changed = false;
  for (const day of days) {
    if (!day || known.has(day)) continue;
    known.add(day);
    changed = true;
  }
  if (!changed) return false;
  entry.days = [...known].sort().slice(-MAX_DAYS);
  data[peerId] = entry;
  return true;
}

export function trackHistory(peerId: string, messages: MessageItem[]) {
  if (!messages.length) return;
  const days = messages.map((message) => dayKey(message.date));
  if (addDays(peerId, days)) commit();
}

export function trackMessage(peerId: string, seconds: number) {
  if (addDays(peerId, [dayKey(seconds)])) commit();
}

export function streakOf(peerId: string): number {
  const entry = data[peerId];
  if (!entry?.days.length) return 0;
  const days = new Set(entry.days);
  const today = todayKey();
  let cursor = days.has(today) ? today : shiftDay(today, -1);
  if (!days.has(cursor)) return 0;
  let streak = 0;
  while (days.has(cursor)) {
    streak += 1;
    cursor = shiftDay(cursor, -1);
  }
  return streak;
}

export function zapiDays(peerId: string): number {
  const days = streakOf(peerId);
  return days >= 3 ? days : 0;
}

export function forgetBrokenZapi() {
  const today = todayKey();
  const yesterday = shiftDay(today, -1);
  let changed = false;
  for (const [peerId, entry] of Object.entries(data)) {
    const last = entry.days[entry.days.length - 1];
    if (!last) {
      delete data[peerId];
      changed = true;
      continue;
    }
    if (last !== today && last !== yesterday) {
      delete data[peerId];
      changed = true;
    }
  }
  if (changed) commit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useZapi(peerId: string | null | undefined): number {
  const tick = useSyncExternalStore(
    subscribe,
    () => version,
    () => version,
  );
  void tick;
  if (!peerId) return 0;
  return zapiDays(peerId);
}
