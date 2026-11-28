import { useSyncExternalStore } from 'react';
import { Icon } from './components/Icons';

export type ToastKind = 'info' | 'success' | 'error' | 'warning';

export type ToastItem = {
  id: number;
  text: string;
  title?: string;
  kind: ToastKind;
};

const DURATION = 4200;
let items: ToastItem[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const timers = new Map<number, number>();

function emit() {
  for (const listener of listeners) listener();
}

export function dismissToast(id: number) {
  const timer = timers.get(id);
  if (timer) window.clearTimeout(timer);
  timers.delete(id);
  items = items.filter((item) => item.id !== id);
  emit();
}

export function toast(text: string, kind: ToastKind = 'info', title?: string) {
  const message = String(text ?? '').trim();
  if (!message) return;
  const id = nextId++;
  const fallbackTitle =
    kind === 'error'
      ? 'Не получилось'
      : kind === 'success'
        ? 'Готово'
        : kind === 'warning'
          ? 'Внимание'
          : 'Уведомление';
  items = [...items.slice(-3), { id, text: message, kind, title: title ?? fallbackTitle }];
  emit();
  timers.set(
    id,
    window.setTimeout(() => dismissToast(id), DURATION),
  );
}

export function toastError(error: unknown, title?: string) {
  toast(error instanceof Error ? error.message : String(error), 'error', title);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const ICONS: Record<ToastKind, string> = {
  info: 'info',
  success: 'check',
  error: 'alert',
  warning: 'alert',
};

export function ToastHost() {
  const list = useSyncExternalStore(
    subscribe,
    () => items,
    () => items,
  );

  return (
    <div className="toast-host" role="status" aria-live="polite">
      {list.map((item) => (
        <div key={item.id} className={`toast toast-${item.kind}`}>
          <span className="toast-icon">
            <Icon name={ICONS[item.kind]} size={17} />
          </span>
          <div className="toast-text">
            <b>{item.title}</b>
            <span>{item.text}</span>
          </div>
          <button className="toast-close" onClick={() => dismissToast(item.id)} aria-label="Закрыть">
            <Icon name="close" size={12} />
          </button>
          <i className="toast-timer" style={{ animationDuration: `${DURATION}ms` }} />
        </div>
      ))}
    </div>
  );
}
