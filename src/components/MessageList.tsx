import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Fragment, useLayoutEffect } from 'react';
import type { AnimationItem } from 'lottie-web';
import { gunzipSync } from 'fflate';
import type { ChatItem, MessageItem } from '../types';
import { formatDay, formatTime } from '../api';
import { RichText } from '../rich';
import { Icon } from './Icons';

export function hueOf(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) hash = (hash * 31 + value.charCodeAt(i)) % 360;
  return hash;
}

function isTgs(mime?: string, name?: string): boolean {
  const m = mime?.toLowerCase() ?? '';
  const n = name?.toLowerCase() ?? '';
  return m.includes('tgsticker') || n.endsWith('.tgs');
}

function isAnim(mime?: string): boolean {
  const m = mime?.toLowerCase() ?? '';
  return m.includes('tgs') || m.includes('rlottie');
}

export function LottieFile({ url, autoplay = true, loop = true }: { url: string; autoplay?: boolean; loop?: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    let animation: AnimationItem | null = null;
    const load = async () => {
      const response = await fetch(url);
      if (!response.ok) throw new Error('fetch failed');
      let raw = new Uint8Array(await response.arrayBuffer());
      if (raw[0] === 0x1f && raw[1] === 0x8b) raw = gunzipSync(raw);
      const json = JSON.parse(new TextDecoder().decode(raw));
      if (!alive || !host.current) return;
      const { default: lottie } = await import('lottie-web');
      if (!alive || !host.current) return;
      animation = lottie.loadAnimation({
        container: host.current,
        renderer: 'svg',
        loop,
        autoplay,
        animationData: json,
      });
    };
    load().catch(() => {
      if (alive) setFailed(true);
    });
    return () => {
      alive = false;
      animation?.destroy();
    };
  }, [url, loop]);

  if (failed) {
    return (
      <span className="lottie-fallback">
        <Icon name="sticker" size={16} />
      </span>
    );
  }
  return <div className="lottie-host" ref={host} />;
}

export function StickerMedia({
  url,
  media,
  autoplay,
}: {
  url: string | null;
  media: { mime?: string; name?: string } | null;
  autoplay: boolean;
}) {
  if (isTgs(media?.mime ?? undefined, media?.name)) {
    return url ? <LottieFile url={url} autoplay={autoplay} /> : <span className="lottie-fallback" />;
  }
  if (!url) return null;
  return <img className="sticker-img" src={url} alt="" draggable={false} />;
}

export function useStickerAnim(media: { mime?: string; name?: string } | null): boolean {
  return isAnim(media?.mime) || isTgs(undefined, media?.name);
}

export function useDraft(peerId: string | null, enabled: boolean) {
  const key = peerId ? `macgram.draft.${peerId}` : null;
  const [text, setTextState] = useState('');

  useEffect(() => {
    if (!key || !enabled) {
      setTextState('');
      return;
    }
    setTextState(localStorage.getItem(key) ?? '');
  }, [key, enabled]);

  const setText = useCallback(
    (value: string) => {
      setTextState(value);
      if (!key || !enabled) return;
      if (value) localStorage.setItem(key, value);
      else localStorage.removeItem(key);
    },
    [key, enabled],
  );

  const clear = useCallback(() => {
    setTextState('');
    if (key) localStorage.removeItem(key);
  }, [key]);

  return [text, setText, clear] as const;
}

type MessageListProps = {
  peerId: string;
  messages: MessageItem[];
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  chat: ChatItem;
  searching: boolean;
  emptyText?: string;
  animatedStickers: boolean;
  largeEmoji: boolean;
  onLoadMore: () => void;
  onTgLink: (target: { tg?: number | null; username?: string | null; url: string }) => void;
  onToast: (text: string) => void;
  renderMedia: (message: MessageItem) => React.ReactNode;
  renderGift: (message: MessageItem) => React.ReactNode;
  renderButtons: (message: MessageItem) => React.ReactNode;
  onMessageMenu: (event: React.MouseEvent, message: MessageItem) => void;
};

export function MessageList({
  peerId,
  messages,
  loading,
  loadingMore,
  hasMore,
  chat,
  searching,
  emptyText,
  animatedStickers,
  largeEmoji,
  onLoadMore,
  onTgLink,
  onToast,
  renderMedia,
  renderGift,
  renderButtons,
  onMessageMenu,
}: MessageListProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const prevPeer = useRef<string | null>(null);
  const prevHeight = useRef(0);
  const prevTop = useRef(0);
  const prevFirst = useRef<number | null>(null);
  const prevCount = useRef(0);
  const atBottom = useRef(true);

  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const first = messages[0]?.id ?? null;
    const peerChanged = prevPeer.current !== peerId;

    if (searching) {
      element.scrollTop = 0;
    } else if (peerChanged) {
      element.scrollTop = element.scrollHeight;
      atBottom.current = true;
    } else if (messages.length) {
      const prepended = first !== null && prevFirst.current !== null && first !== prevFirst.current;
      if (prepended) {
        element.scrollTop = element.scrollHeight - prevHeight.current + prevTop.current;
      } else if (messages.length > prevCount.current && atBottom.current) {
        element.scrollTop = element.scrollHeight;
      }
    }

    prevPeer.current = peerId;
    prevHeight.current = element.scrollHeight;
    prevTop.current = element.scrollTop;
    prevFirst.current = first;
    prevCount.current = messages.length;
  }, [peerId, messages]);

  const days = useMemo(() => {
    const groups: Array<{ day: string; items: MessageItem[] }> = [];
    for (const message of messages) {
      const day = new Date(message.date * 1000).toDateString();
      const last = groups[groups.length - 1];
      if (last && last.day === day) last.items.push(message);
      else groups.push({ day, items: [message] });
    }
    return groups;
  }, [messages]);

  if (loading) {
    return (
      <div className="messages" ref={scroller}>
        <div className="messages-loading">
          <span className="spinner" />
          <p>Загружаем историю…</p>
        </div>
      </div>
    );
  }

  return (
    <div
      className="messages"
      ref={scroller}
      onScroll={(event) => {
        const element = event.currentTarget;
        prevTop.current = element.scrollTop;
        atBottom.current = element.scrollHeight - element.scrollTop - element.clientHeight < 80;
        if (element.scrollTop < 72 && hasMore && !loadingMore) onLoadMore();
      }}
    >
      {hasMore && (
        <div className="messages-more">
          <button className="load-more" onClick={onLoadMore} disabled={loadingMore}>
            {loadingMore ? 'Загружаем…' : 'Загрузить ещё'}
          </button>
        </div>
      )}
      {!messages.length && (
        <div className="messages-empty">
          <div className="messages-empty-icon">
            <Icon name={searching ? 'search' : 'send'} size={28} />
          </div>
          <p>{emptyText ?? 'Пока ни одного сообщения'}</p>
          <small>
            {searching ? 'Попробуйте другой запрос' : 'Напишите первым — это лучший способ начать разговор'}
          </small>
        </div>
      )}
      {days.map((group) => (
        <Fragment key={group.day}>
          <div className="day-divider">
            <span>{formatDay(group.items[0].date)}</span>
          </div>
          {group.items.map((message, index) => {
            const previous = group.items[index - 1];
            const next = group.items[index + 1];
            const sameGroup = (a?: MessageItem) =>
              Boolean(
                a &&
                  a.out === message.out &&
                  a.senderName === message.senderName &&
                  !a.service &&
                  !message.service &&
                  message.date - a.date <= 300 &&
                  a.date <= message.date,
              );

            if (message.service) {
              return (
                <div className="service-row" key={message.id}>
                  <span>{message.text || 'Служебное сообщение'}</span>
                </div>
              );
            }

            const grouped = sameGroup(previous);
            const last = !sameGroup(next);
            const stickerOnly = message.media?.kind === 'sticker' && !message.text;
            const showSender = !grouped && !message.out && chat.kind === 'group' && Boolean(message.senderName);

            return (
              <div
                key={message.id}
                className={`message-row ${message.out ? 'out' : 'in'}${grouped ? ' grouped' : ''}${
                  last ? ' tail' : ''
                }`}
              >
                <div
                  className={`bubble ${message.out ? 'out' : 'in'}${stickerOnly ? ' sticker' : ''}`}
                  style={{ '--sender-hue': hueOf(message.senderName || 'user') } as React.CSSProperties}
                  onContextMenu={(event) => onMessageMenu(event, message)}
                >
                  {showSender && <div className="bubble-sender">{message.senderName}</div>}
                  {message.media && renderMedia(message)}
                  {message.gift && renderGift(message)}
                  {message.text && (
                    <RichText
                      text={message.text}
                      entities={message.entities}
                      largeEmoji={largeEmoji && !message.media}
                      onTgLink={onTgLink}
                      onToast={onToast}
                    />
                  )}
                  {renderButtons(message)}
                  <div className="bubble-meta">
                    <span>{formatTime(message.date)}</span>
                    {message.out && (
                      <span
                        className={`receipt${message.id <= chat.readOutbox ? ' read' : ''}`}
                        title={message.id <= chat.readOutbox ? 'Прочитано' : 'Отправлено'}
                      >
                        <Icon name={message.id <= chat.readOutbox ? 'checks' : 'check'} size={13} />
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </Fragment>
      ))}
      <div className="messages-tail" />
    </div>
  );
}
