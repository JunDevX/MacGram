import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { AnimationItem } from 'lottie-web';
import { gunzipSync } from 'fflate';
import { open } from '@tauri-apps/plugin-dialog';
import type { ChatItem, MediaInfo, MessageItem } from '../types';
import { api, formatDay, formatSize, formatTime } from '../api';
import { APP_BUILD } from '../constants';
import { Avatar } from './Avatar';
import { Icon } from './Icons';

type ChatProps = {
  chat: ChatItem | null;
  messages: MessageItem[];
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  onSend: (text: string) => void;
  onSendFile: (path: string) => void;
  onLoadMore: () => void;
  onBotButton: (message: MessageItem, data: string) => void;
  onToast: (text: string) => void;
};

const EMOJI = [
  '😀', '😄', '😁', '😆', '😅', '😂', '🙂', '😉', '😊', '😍', '😘', '😎',
  '🤔', '😐', '😴', '😢', '😭', '😡', '🤯', '🥳', '👍', '👎', '👏', '🙏',
  '💪', '🤝', '👋', '❤️', '🔥', '✨', '🎉', '💯', '✅', '❌', '⚡', '🌙',
  '☀️', '🌿', '🍀', '🌸', '🐱', '🐶', '🍕', '☕', '🎧', '📎', '📌', '💬',
];

function hueOf(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) hash = (hash * 31 + value.charCodeAt(i)) % 360;
  return hash;
}

function isTgs(media: MediaInfo): boolean {
  const mime = media.mime?.toLowerCase() ?? '';
  const name = media.name?.toLowerCase() ?? '';
  return mime.includes('tgsticker') || name.endsWith('.tgs');
}

function TgsSticker({ peerId, messageId }: { peerId: string; messageId: number }) {
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    let animation: AnimationItem | null = null;

    const load = async () => {
      const path = await api.media.url(peerId, messageId);
      if (!path) throw new Error('no media');
      const response = await fetch(api.media.src(path));
      if (!response.ok) throw new Error('media fetch failed');
      const raw = new Uint8Array(await response.arrayBuffer());
      const json = JSON.parse(new TextDecoder().decode(gunzipSync(raw)));
      if (!alive || !host.current) return;
      const { default: lottie } = await import('lottie-web');
      if (!alive || !host.current) return;
      animation = lottie.loadAnimation({
        container: host.current,
        renderer: 'svg',
        loop: true,
        autoplay: true,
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
  }, [peerId, messageId]);

  if (failed) {
    return (
      <div className="media-tgs fallback">
        <span className="media-tgs-icon">
          <Icon name="sticker" size={26} />
        </span>
        <b>Анимированный стикер</b>
        <small>TGS · не удалось воспроизвести</small>
      </div>
    );
  }

  return (
    <div className="media-tgs live">
      <div className="media-tgs-player" ref={host} />
    </div>
  );
}

function MediaView({ peerId, message, onToast }: { peerId: string; message: MessageItem; onToast: (text: string) => void }) {
  const media = message.media as MediaInfo;
  const inline =
    media.kind === 'photo' ||
    (media.kind === 'sticker' &&
      !isTgs(media) &&
      (Boolean(media.mime?.startsWith('image/')) || Boolean(media.name?.toLowerCase().endsWith('.webp'))));
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!inline) return;
    let alive = true;
    api.media
      .url(peerId, message.id)
      .then((value) => {
        if (!alive) return;
        if (value) setUrl(api.media.src(value));
        else setFailed(true);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [peerId, message.id, inline]);

  if (media.kind === 'sticker' && isTgs(media)) {
    return <TgsSticker peerId={peerId} messageId={message.id} />;
  }

  if (inline) {
    if (failed) return <div className="media-note">Медиа недоступно</div>;
    if (!url) return <div className={`media-skeleton${media.kind === 'sticker' ? ' sticker' : ''}`} />;
    return (
      <img
        className={media.kind === 'sticker' ? 'media-sticker' : 'media-image'}
        src={url}
        alt=""
        draggable={false}
        onClick={() => api.media.open(peerId, message.id)}
        onError={() => setFailed(true)}
      />
    );
  }

  const icon =
    media.kind === 'video' || media.kind === 'gif'
      ? 'play'
      : media.kind === 'voice' || media.kind === 'audio'
        ? 'mic'
        : media.kind === 'geo'
          ? 'pin'
          : media.kind === 'poll'
            ? 'chat'
            : 'file';
  const title =
    media.kind === 'geo'
      ? 'Геопозиция'
      : media.kind === 'contact'
        ? 'Контакт'
        : media.kind === 'poll'
          ? 'Опрос'
          : media.kind === 'voice'
            ? 'Голосовое сообщение'
            : media.kind === 'audio'
              ? 'Аудио'
              : media.kind === 'video'
                ? 'Видео'
                : media.kind === 'gif'
                  ? 'GIF'
                  : media.name || 'Файл';
  const hint =
    media.kind === 'geo'
      ? 'Открыть на карте'
      : media.kind === 'voice'
        ? 'Голосовое'
        : formatSize(media.size) || 'Открыть';

  return (
    <button
      className={`media-file media-${media.kind}`}
      onClick={() => {
        api.media
          .open(peerId, message.id)
          .then((result) => {
            if (!result.ok) onToast(result.error || 'Не удалось открыть медиа');
          })
          .catch((err) => onToast(String(err)));
      }}
    >
      <span className="media-file-icon">
        <Icon name={icon} size={18} filled={icon === 'play'} />
      </span>
      <span className="media-file-text">
        <b>{title}</b>
        <small>{hint}</small>
      </span>
      <Icon name="download" size={16} />
    </button>
  );
}

function BotButtons({
  message,
  onBotButton,
  onToast,
}: {
  message: MessageItem;
  onBotButton: (message: MessageItem, data: string) => void;
  onToast: (text: string) => void;
}) {
  if (!message.buttons.length) return null;
  return (
    <div className="bot-buttons">
      {message.buttons.map((row, index) => (
        <div className="bot-row" key={index}>
          {row.map((button, buttonIndex) => (
            <button
              key={buttonIndex}
              className="bot-button"
              onClick={() => {
                if (button.url) {
                  api.app.openExternal(button.url).catch((err) => onToast(String(err)));
                } else if (button.data) {
                  onBotButton(message, button.data);
                }
              }}
            >
              {button.text}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}

function Bubble({
  message,
  peerId,
  showSender,
  chatKind,
  grouped,
  last,
  read,
  onBotButton,
  onToast,
}: {
  message: MessageItem;
  peerId: string;
  showSender: boolean;
  chatKind: ChatItem['kind'];
  grouped: boolean;
  last: boolean;
  read: boolean;
  onBotButton: (message: MessageItem, data: string) => void;
  onToast: (text: string) => void;
}) {
  if (message.service) {
    return (
      <div className="service-row">
        <span>{message.text || 'Служебное сообщение'}</span>
      </div>
    );
  }

  const stickerOnly = message.media?.kind === 'sticker' && !message.text;
  const senderStyle = { '--sender-hue': hueOf(message.senderName || 'user') } as CSSProperties;

  return (
    <div className={`message-row ${message.out ? 'out' : 'in'}${grouped ? ' grouped' : ''}`}>
      <div
        className={`bubble ${message.out ? 'out' : 'in'}${stickerOnly ? ' sticker' : ''}${last ? ' last' : ''}`}
        style={senderStyle}
      >
        {showSender && chatKind !== 'user' && !message.out && message.senderName && (
          <div className="bubble-sender">{message.senderName}</div>
        )}
        {message.media && <MediaView peerId={peerId} message={message} onToast={onToast} />}
        {message.text && <div className="bubble-text">{message.text}</div>}
        <BotButtons message={message} onBotButton={onBotButton} onToast={onToast} />
        <div className="bubble-meta">
          <span>{formatTime(message.date)}</span>
          {message.out && (
            <span className={`receipt${read ? ' read' : ''}`} title={read ? 'Прочитано' : 'Отправлено'}>
              <Icon name={read ? 'checks' : 'check'} size={12} />
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function MessageList({
  peerId,
  messages,
  loading,
  loadingMore,
  hasMore,
  chatKind,
  readOutbox,
  searching,
  emptyText,
  onLoadMore,
  onBotButton,
  onToast,
}: {
  peerId: string;
  messages: MessageItem[];
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  chatKind: ChatItem['kind'];
  readOutbox: number;
  searching: boolean;
  emptyText?: string;
  onLoadMore: () => void;
  onBotButton: (message: MessageItem, data: string) => void;
  onToast: (text: string) => void;
}) {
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
          <div className="messages-empty-icon">{searching ? '⌕' : '✳'}</div>
          <p>{emptyText ?? 'Пока ни одного сообщения'}</p>
          <small>
            {searching
              ? 'Попробуйте другой запрос'
              : 'Напишите первым — это лучший способ начать разговор'}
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
                  message.date - a.date <= 300 &&
                  a.date <= message.date,
              );
            const grouped = sameGroup(previous);
            const last = !sameGroup(next);
            const showSender = !grouped;
            return (
              <Bubble
                key={message.id}
                message={message}
                peerId={peerId}
                showSender={showSender}
                chatKind={chatKind}
                grouped={grouped}
                last={last}
                read={message.id <= readOutbox}
                onBotButton={onBotButton}
                onToast={onToast}
              />
            );
          })}
        </Fragment>
      ))}
      <div className="messages-tail" />
    </div>
  );
}

function Composer({
  onSend,
  onAttach,
  onToast,
}: {
  onSend: (text: string) => void;
  onAttach: (path: string) => void;
  onToast: (text: string) => void;
}) {
  const [text, setText] = useState('');
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);

  const pickFile = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const selected = await open({
        multiple: false,
        directory: false,
        title: 'Отправить файл',
      });
      if (typeof selected === 'string') onAttach(selected);
    } catch (err) {
      onToast(String(err));
    } finally {
      setBusy(false);
    }
  };

  const grow = () => {
    const element = field.current;
    if (!element) return;
    element.style.height = '0px';
    element.style.height = `${Math.min(element.scrollHeight, 132)}px`;
  };

  const insert = (value: string) => {
    const element = field.current;
    const start = element?.selectionStart ?? text.length;
    const end = element?.selectionEnd ?? start;
    const next = text.slice(0, start) + value + text.slice(end);
    setText(next);
    requestAnimationFrame(() => {
      if (!element) return;
      element.focus();
      element.setSelectionRange(start + value.length, start + value.length);
      grow();
    });
  };

  const submit = () => {
    const value = text.trim();
    if (!value) return;
    onSend(value);
    setText('');
    setEmojiOpen(false);
    requestAnimationFrame(() => {
      if (field.current) {
        field.current.style.height = '24px';
        field.current.focus();
      }
    });
  };

  return (
    <form
      className="composer"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {emojiOpen && (
        <div className="emoji-panel">
          {EMOJI.map((emoji) => (
            <button type="button" key={emoji} onClick={() => insert(emoji)}>
              {emoji}
            </button>
          ))}
        </div>
      )}
      <div className="composer-field">
        <button
          type="button"
          className="composer-icon"
          onClick={pickFile}
          disabled={busy}
          aria-label="Прикрепить файл"
          title="Прикрепить файл"
        >
          <Icon name="paperclip" size={20} />
        </button>
        <button
          type="button"
          className={`composer-icon${emojiOpen ? ' active' : ''}`}
          onClick={() => setEmojiOpen((value) => !value)}
          aria-label="Эмодзи"
          title="Эмодзи"
        >
          <Icon name="emoji" size={21} />
        </button>
        <textarea
          ref={field}
          rows={1}
          value={text}
          placeholder="Написать сообщение…"
          onChange={(event) => {
            setText(event.target.value);
            grow();
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setEmojiOpen(false);
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              submit();
            }
          }}
        />
        <button
          type="submit"
          className="round-btn send"
          disabled={!text.trim()}
          aria-label="Отправить"
          title="Отправить (Enter)"
        >
          <Icon name="send" size={18} />
        </button>
      </div>
    </form>
  );
}

function subtitleOf(chat: ChatItem): string {
  if (chat.kind === 'channel') return chat.verified ? 'подтверждённый канал' : 'канал';
  if (chat.kind === 'group') return 'группа';
  return chat.premium ? 'Telegram Premium' : 'личный чат';
}

export function ChatPane({
  chat,
  messages,
  loading,
  loadingMore,
  hasMore,
  onSend,
  onSendFile,
  onLoadMore,
  onBotButton,
  onToast,
}: ChatProps) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');

  useEffect(() => {
    setSearchOpen(false);
    setQuery('');
  }, [chat?.id]);

  const needle = query.trim().toLowerCase();
  const searching = searchOpen && needle.length > 0;
  const visible = useMemo(() => {
    if (!needle) return messages;
    return messages.filter(
      (message) =>
        message.text.toLowerCase().includes(needle) ||
        message.senderName.toLowerCase().includes(needle) ||
        (message.media?.name ?? '').toLowerCase().includes(needle),
    );
  }, [messages, needle]);

  if (!chat) {
    return (
      <section className="chat-pane empty">
        <div className="welcome">
          <div className="welcome-mark">
            <Icon name="send" size={28} filled />
          </div>
          <h1>MacGram</h1>
          <p>Выберите чат слева, чтобы начать общение</p>
          <small>Telegram-клиент в стиле macOS · build: {APP_BUILD}</small>
        </div>
      </section>
    );
  }

  return (
    <section className={`chat-pane${chat.kind === 'channel' ? ' channel' : ''}`}>
      <header className="chat-header">
        <Avatar peerId={chat.id} title={chat.title} size={42} premium={chat.premium} />
        <div className="chat-header-text">
          <div className="chat-header-title">
            {chat.title}
            {chat.verified && (
              <span className="verified" title="Подтверждённый аккаунт">
                <Icon name="check" size={8} />
              </span>
            )}
          </div>
          <small>{subtitleOf(chat)}</small>
        </div>
        <div className="chat-header-tools">
          <button
            className={`round-btn ghost${searchOpen ? ' active' : ''}`}
            onClick={() => {
              setSearchOpen((value) => !value);
              setQuery('');
            }}
            aria-label="Поиск по чату"
          >
            <Icon name="search" size={17} />
          </button>
          <button className="round-btn ghost" onClick={() => onToast('О чате: скоро')} aria-label="Информация">
            <Icon name="info" size={17} />
          </button>
        </div>
      </header>

      {searchOpen && (
        <div className="chat-searchbar">
          <Icon name="search" size={15} />
          <input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Поиск по загруженной истории"
            spellCheck={false}
          />
          <span className="chat-search-count">{searching ? `Найдено: ${visible.length}` : ''}</span>
          <button
            className="round-btn ghost tiny"
            onClick={() => {
              setSearchOpen(false);
              setQuery('');
            }}
            aria-label="Закрыть поиск"
          >
            <Icon name="close" size={12} />
          </button>
        </div>
      )}

      <div className="chat-wallpaper">
        <MessageList
          peerId={chat.id}
          messages={visible}
          loading={loading}
          loadingMore={searching ? false : loadingMore}
          hasMore={searching ? false : hasMore}
          chatKind={chat.kind}
          readOutbox={chat.readOutbox}
          searching={searching}
          emptyText={searching ? 'Ничего не найдено' : undefined}
          onLoadMore={onLoadMore}
          onBotButton={onBotButton}
          onToast={onToast}
        />
      </div>

      <Composer onSend={onSend} onAttach={onSendFile} onToast={onToast} />
    </section>
  );
}
