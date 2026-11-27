import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { ChatItem, MediaInfo, MessageItem } from '../types';
import { api, formatDay, formatSize, formatTime } from '../api';
import { APP_BUILD } from '../constants';
import { Avatar } from './Avatar';
import { Icon } from './Icons';

type ChatProps = {
  chat: ChatItem | null;
  messages: MessageItem[];
  loading: boolean;
  onSend: (text: string) => void;
};

function MediaView({ peerId, message }: { peerId: string; message: MessageItem }) {
  const media = message.media as MediaInfo;
  const inline =
    media.kind === 'photo' ||
    (media.kind === 'sticker' &&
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
          : 'file';
  const label =
    media.kind === 'geo'
      ? 'Геопозиция'
      : media.kind === 'contact'
        ? 'Контакт'
        : media.kind === 'poll'
          ? 'Опрос'
          : media.name || (media.kind === 'sticker' ? 'Стикер' : 'Файл');

  return (
    <button className="media-file" onClick={() => api.media.open(peerId, message.id)}>
      <span className="media-file-icon">
        <Icon name={icon} size={17} filled={icon === 'play'} />
      </span>
      <span className="media-file-text">
        <b>{label}</b>
        <small>{formatSize(media.size) || 'Открыть'}</small>
      </span>
      <Icon name="download" size={15} />
    </button>
  );
}

function Bubble({
  message,
  peerId,
  showSender,
  chatKind,
}: {
  message: MessageItem;
  peerId: string;
  showSender: boolean;
  chatKind: ChatItem['kind'];
}) {
  if (message.service) {
    return (
      <div className="service-row">
        <span>{message.text || 'Служебное сообщение'}</span>
      </div>
    );
  }

  const stickerOnly = message.media?.kind === 'sticker' && !message.text;
  return (
    <div className={`message-row${message.out ? ' out' : ' in'}`}>
      <div className={`bubble${message.out ? ' out' : ' in'}${stickerOnly ? ' sticker' : ''}`}>
        {showSender && chatKind !== 'user' && !message.out && message.senderName && (
          <div className="bubble-sender">{message.senderName}</div>
        )}
        {message.media && <MediaView peerId={peerId} message={message} />}
        {message.text && <div className="bubble-text">{message.text}</div>}
        <div className="bubble-meta">
          {message.out && <Icon name="check" size={11} />}
          <span>{formatTime(message.date)}</span>
        </div>
      </div>
    </div>
  );
}

function MessageList({
  peerId,
  messages,
  loading,
  chatKind,
}: {
  peerId: string;
  messages: MessageItem[];
  loading: boolean;
  chatKind: ChatItem['kind'];
}) {
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    element.scrollTop = element.scrollHeight;
  }, [peerId, messages.length, loading]);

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
    <div className="messages" ref={scroller}>
      {!messages.length && (
        <div className="messages-empty">
          <div className="messages-empty-icon">✳</div>
          <p>Пока ни одного сообщения</p>
          <small>Напишите первым — это лучший способ начать разговор</small>
        </div>
      )}
      {days.map((group) => (
        <Fragment key={group.day}>
          <div className="day-divider">
            <span>{formatDay(group.items[0].date)}</span>
          </div>
          {group.items.map((message, index) => {
            const previous = group.items[index - 1];
            const showSender =
              !previous ||
              previous.out !== message.out ||
              previous.senderName !== message.senderName ||
              message.date - previous.date > 300;
            return (
              <Bubble
                key={message.id}
                message={message}
                peerId={peerId}
                showSender={showSender}
                chatKind={chatKind}
              />
            );
          })}
        </Fragment>
      ))}
      <div className="messages-tail" />
    </div>
  );
}

function Composer({ onSend }: { onSend: (text: string) => void }) {
  const [text, setText] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);

  const grow = () => {
    const element = field.current;
    if (!element) return;
    element.style.height = '0px';
    element.style.height = `${Math.min(element.scrollHeight, 120)}px`;
  };

  const submit = () => {
    const value = text.trim();
    if (!value) return;
    onSend(value);
    setText('');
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
      <div className="composer-field">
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
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              submit();
            }
          }}
        />
        <button type="submit" className="round-btn send" disabled={!text.trim()} aria-label="Отправить" title="Отправить (Enter)">
          <Icon name="send" size={17} />
        </button>
      </div>
    </form>
  );
}

export function ChatPane({ chat, messages, loading, onSend }: ChatProps) {
  if (!chat) {
    return (
      <section className="chat-pane empty">
        <div className="welcome">
          <div className="welcome-mark">
            <Icon name="send" size={26} filled />
          </div>
          <h1>MacGram</h1>
          <p>Выберите чат слева, чтобы начать общение</p>
          <small>Telegram-клиент в стиле macOS · build: {APP_BUILD}</small>
        </div>
      </section>
    );
  }

  const subtitle =
    chat.kind === 'user'
      ? chat.premium
        ? 'Telegram Premium'
        : 'Личный чат'
      : chat.kind === 'group'
        ? 'Группа'
        : 'Канал';

  return (
    <section className="chat-pane">
      <header className="chat-header">
        <Avatar peerId={chat.id} title={chat.title} size={34} premium={chat.premium} />
        <div className="chat-header-text">
          <div className="chat-header-title">
            {chat.title}
            {chat.premium && (
              <span className="premium-chip" title="Telegram Premium">
                <Icon name="star" size={10} filled /> Premium
              </span>
            )}
          </div>
          <small>{subtitle}</small>
        </div>
      </header>
      <MessageList peerId={chat.id} messages={messages} loading={loading} chatKind={chat.kind} />
      <Composer onSend={onSend} />
    </section>
  );
}
