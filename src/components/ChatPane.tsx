import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { invoke } from '@tauri-apps/api/core';
import type { ChatItem, MessageItem, PeerInfo } from '../types';
import { api, formatDay, formatSize, formatTime } from '../api';
import { Icon } from './Icons';
import { Avatar } from './Avatar';
import { MessageList, StickerMedia, LottieFile, useDraft, hueOf } from './MessageList';
import { EmojiPicker, type PremiumPack } from '../rich';
import { usePrefs } from '../prefs';
import { useZapi } from '../zapi';
import { toast } from '../toast';
import { EMOJI_PACKS } from '../emoji';

type Props = {
  chat: ChatItem | null;
  messages: MessageItem[];
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  premium: boolean;
  myName: string;
  onSend: (text: string) => void;
  onSendFile: (path: string) => void;
  onLoadMore: () => void;
  onBack: () => void;
  onBotButton: (message: MessageItem, data: string) => void;
  onTgLink: (target: { tg?: number | null; username?: string | null; url: string }) => void;
  onOpenPeer: (info: PeerInfo, chat: ChatItem) => void;
};

const PREMIUM_FEATURES = [
  'Анимированные и премиум-эмодзи в статусе',
  'Стикеры и реакции из платных паков',
  'Свои папки чатов с иконками',
  'Увеличенные лимиты и приоритет загрузки',
];

export function ChatPane({
  chat,
  messages,
  loading,
  loadingMore,
  hasMore,
  premium,
  myName,
  onSend,
  onSendFile,
  onLoadMore,
  onBack,
  onBotButton,
  onTgLink,
  onOpenPeer,
}: Props) {
  const prefs = usePrefs();
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [info, setInfo] = useState<PeerInfo | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number; toward: 'top' | 'bottom'; message?: MessageItem } | null>(
    null,
  );
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [premiumPacks, setPremiumPacks] = useState<PremiumPack[]>([]);
  const zapi = useZapi(chat?.kind === 'user' ? chat.id : null);

  useEffect(() => {
    setSearchOpen(false);
    setQuery('');
    setInfoOpen(false);
    setEmojiOpen(false);
    setMenu(null);
    if (!chat) {
      setInfo(null);
      return;
    }
    let alive = true;
    setInfo(null);
    invoke<PeerInfo>('peer_info', { peerId: chat.id })
      .then((value) => {
        if (alive) setInfo(value);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [chat?.id]);

  useEffect(() => {
    if (!chat) return;
    let alive = true;
    invoke<PremiumPack[]>('sticker_packs')
      .then((packs) => {
        if (alive) setPremiumPacks(packs);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [chat?.id]);

  const needle = query.trim().toLowerCase();
  const searching = searchOpen && needle.length > 0;
  const visible = useMemoList(messages, needle);

  if (!chat) {
    return (
      <section className="chat-pane empty">
        <div className="welcome">
          <div className="welcome-mark">
            <Icon name="send" size={30} filled />
          </div>
          <h1>MacGram</h1>
          <p>Выберите чат, чтобы начать общение</p>
          <small>Telegram в эстетике macOS</small>
        </div>
      </section>
    );
  }

  const canPost = chat.kind !== 'channel' || chat.canPost !== false;
  const subtitle = subtitleOf(chat, info);

  const renderMedia = (message: MessageItem) => (
    <MediaView
      peerId={chat.id}
      message={message}
      animated={prefs.animatedStickers}
      onToast={(text) => toast(text, 'error')}
    />
  );

  const renderButtons = (message: MessageItem) =>
    message.buttons.length ? (
      <div className="bot-buttons">
        {message.buttons.map((row, index) => (
          <div className="bot-row" key={index}>
            {row.map((button, buttonIndex) => (
              <button
                key={buttonIndex}
                className="bot-button"
                onClick={() => {
                  if (button.url) openSmartLink(button.url, onTgLink);
                  else if (button.data) onBotButton(message, button.data);
                }}
              >
                {button.text}
              </button>
            ))}
          </div>
        ))}
      </div>
    ) : null;

  return (
    <section className={`chat-pane kind-${chat.kind}`}>
      <header className="chat-header">
        <div className="chat-header-pill">
          <button className="chat-back" onClick={onBack} aria-label="Закрыть чат" title="К списку чатов">
            <Icon name="chevronLeft" size={17} />
          </button>
          <button className="chat-header-main" onClick={() => setInfoOpen(true)} title="Информация о чате">
            <Avatar
              peerId={chat.id}
              title={chat.title}
              size={38}
              premium={chat.premium}
              online={chat.kind === 'user' ? chat.online : undefined}
            />
            <span className="chat-header-text">
              <span className="chat-header-title">
                {chat.title}
                {chat.verified && (
                  <span className="verified" title="Подтверждённый аккаунт">
                    <Icon name="check" size={8} />
                  </span>
                )}
                {chat.kind === 'user' && zapi >= 3 && (
                  <span className="zapi inline" title={`Ваш zapi: ${zapi} дней подряд`}>
                    <Icon name="flame" size={13} strokeWidth={1.6} />
                  </span>
                )}
              </span>
              <small>{subtitle}</small>
            </span>
          </button>
        </div>
        <div className="chat-header-tools">
          <button
            className={`round-btn ghost glass${searchOpen ? ' active' : ''}`}
            onClick={() => {
              setSearchOpen((value) => !value);
              setQuery('');
            }}
            aria-label="Поиск по чату"
            title="Поиск"
          >
            <Icon name="search" size={17} />
          </button>
          <button
            className="round-btn ghost glass"
            onClick={(event) => {
              const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
              setMenu({ x: rect.right, y: rect.bottom, toward: 'bottom' });
            }}
            aria-label="Ещё"
            title="Ещё"
          >
            <Icon name="more" size={17} />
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
          key={chat.id}
          peerId={chat.id}
          messages={visible}
          loading={loading}
          loadingMore={searching ? false : loadingMore}
          hasMore={searching ? false : hasMore}
          chat={chat}
          searching={searching}
          emptyText={searching ? 'Ничего не найдено' : undefined}
          animatedStickers={prefs.animatedStickers}
          largeEmoji={prefs.largeEmoji}
          onLoadMore={onLoadMore}
          onTgLink={onTgLink}
          onToast={(text) => toast(text, 'error')}
          renderMedia={renderMedia}
          renderButtons={renderButtons}
          onMessageMenu={(event, message) => {
            event.preventDefault();
            setMenu({ x: event.clientX, y: event.clientY, toward: 'top', message });
          }}
        />
      </div>

      <div className="chat-footer">
        {canPost ? (
          <Composer
            peerId={chat.id}
            onSend={onSend}
            onAttach={onSendFile}
            emojiOpen={emojiOpen}
            setEmojiOpen={setEmojiOpen}
            premiumPacks={premiumPacks}
            onPremium={() =>
              toast(
                'Открыть полный каталог платных паков можно в официальном клиенте Telegram. Здесь показываются паки, установленные на вашем аккаунте.',
                'info',
                'Премиум-эмодзи',
              )
            }
            onToast={(text) => toast(text, 'error')}
          />
        ) : (
          <button
            className="readonly-bar"
            onClick={() =>
              toast(
                'В этом канале писать могут только администраторы. Комментировать можно в привязанном обсуждении.',
                'info',
                'Только чтение',
              )
            }
          >
            <Icon name="megaphone" size={16} />В этом канале писать могут только администраторы
          </button>
        )}
      </div>

      {menu && (
        <>
          <div
            className="menu-backdrop"
            onClick={() => setMenu(null)}
            onContextMenu={(event) => {
              event.preventDefault();
              setMenu(null);
            }}
          />
          {menu.message ? (
            <MessageMenu
              menu={menu}
              chat={chat}
              message={menu.message}
              premium={premium}
              myName={myName}
              onClose={() => setMenu(null)}
              onTgLink={onTgLink}
            />
          ) : (
            <ChatMenu
              menu={menu}
              chat={chat}
              info={info}
              premium={premium}
              onClose={() => setMenu(null)}
              onInfo={() => {
                setInfoOpen(true);
                setMenu(null);
              }}
            />
          )}
        </>
      )}

      {infoOpen && <ChatInfoSheet chat={chat} info={info} onClose={() => setInfoOpen(false)} onTgLink={onTgLink} />}
    </section>
  );
}

function useMemoList(messages: MessageItem[], needle: string) {
  const [value, setValue] = useState<MessageItem[]>(messages);
  useEffect(() => {
    if (!needle) {
      setValue(messages);
      return;
    }
    setValue(
      messages.filter(
        (message) =>
          message.text.toLowerCase().includes(needle) ||
          message.senderName.toLowerCase().includes(needle) ||
          (message.media?.name ?? '').toLowerCase().includes(needle),
      ),
    );
  }, [messages, needle]);
  return value;
}

export function subtitleOf(chat: ChatItem, info: PeerInfo | null): string {
  if (chat.kind === 'channel') {
    const base = chat.verified ? 'подтверждённый канал' : 'канал';
    if (info?.participants) return `${info.participants.toLocaleString('ru-RU')} подписчиков · ${base}`;
    return base;
  }
  if (chat.kind === 'group') {
    if (info?.online) return `${info.online} в сети`;
    if (info?.participants) return `${info.participants.toLocaleString('ru-RU')} участников`;
    return 'группа';
  }
  if (chat.online) return 'в сети';
  return chat.premium ? 'Telegram Premium' : 'был(а) недавно';
}

function MediaView({
  peerId,
  message,
  animated,
  onToast,
}: {
  peerId: string;
  message: MessageItem;
  animated: boolean;
  onToast: (text: string) => void;
}) {
  const media = message.media!;
  const inline =
    media.kind === 'photo' ||
    media.kind === 'gif' ||
    (media.kind === 'sticker' &&
      (Boolean(media.mime?.startsWith('image/')) || Boolean(media.name?.toLowerCase().endsWith('.webp'))));
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!inline && media.kind !== 'sticker') return;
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
  }, [peerId, message.id, inline, media.kind]);

  if (media.kind === 'sticker') {
    if (failed) return <div className="media-note">Стикер недоступен</div>;
    if (!url) return <div className="media-skeleton sticker" />;
    return (
      <div className={`sticker-wrap${animated ? ' anim' : ''}`}>
        <StickerMedia url={url} media={media} autoplay={animated} />
      </div>
    );
  }

  if (inline) {
    if (failed) return <div className="media-note">Медиа недоступно</div>;
    if (!url) return <div className="media-skeleton" />;
    return (
      <img
        className="media-image"
        src={url}
        alt=""
        draggable={false}
        onClick={() => api.media.open(peerId, message.id).catch((err) => onToast(String(err)))}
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
            ? 'poll'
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
      onClick={() =>
        api.media
          .open(peerId, message.id)
          .then((result) => {
            if (!result.ok) onToast(result.error || 'Не удалось открыть медиа');
          })
          .catch((err) => onToast(String(err)))
      }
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

function Composer({
  peerId,
  onSend,
  onAttach,
  emojiOpen,
  setEmojiOpen,
  premiumPacks,
  onPremium,
  onToast,
}: {
  peerId: string;
  onSend: (text: string) => void;
  onAttach: (path: string) => void;
  emojiOpen: boolean;
  setEmojiOpen: (value: boolean) => void;
  premiumPacks: PremiumPack[];
  onPremium: () => void;
  onToast: (text: string) => void;
}) {
  const prefs = usePrefs();
  const [text, setText, clear] = useDraft(peerId, prefs.saveDrafts);
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);

  const pickFile = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const { open } = await import('@tauri-apps/plugin-dialog');
      const selected = await open({ multiple: false, directory: false, title: 'Отправить файл' });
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
    element.style.height = `${Math.min(element.scrollHeight, 140)}px`;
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
    clear();
    setEmojiOpen(false);
    requestAnimationFrame(() => {
      if (field.current) {
        field.current.style.height = '24px';
        field.current.focus();
      }
    });
  };

  useEffect(() => {
    if (!emojiOpen) return;
    const close = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (target.closest('.emoji-picker') || target.closest('.emoji-toggle')) return;
      setEmojiOpen(false);
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [emojiOpen, setEmojiOpen]);

  return (
    <form
      className="composer"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {emojiOpen && (
        <EmojiPicker
          onPick={insert}
          onClose={() => setEmojiOpen(false)}
          premiumPacks={premiumPacks}
          onPremium={onPremium}
        />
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
          className={`composer-icon emoji-toggle${emojiOpen ? ' active' : ''}`}
          onClick={() => setEmojiOpen(!emojiOpen)}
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

function MenuShell({
  menu,
  onClose,
  children,
  width = 248,
}: {
  menu: { x: number; y: number; toward: 'top' | 'bottom' };
  onClose: () => void;
  children: React.ReactNode;
  width?: number;
}) {
  const style: React.CSSProperties =
    menu.toward === 'bottom'
      ? { right: Math.max(12, window.innerWidth - menu.x), top: menu.y + 6, width }
      : {
          left: Math.min(Math.max(12, menu.x), window.innerWidth - width - 12),
          bottom: Math.min(window.innerHeight - 12, window.innerHeight - menu.y + 6),
          width,
        };
  return (
    <div className="context-menu chat-actions unfold" style={style}>
      <div onClick={onClose}>{children}</div>
    </div>
  );
}

function Item({
  icon,
  children,
  danger,
  onClick,
  badge,
}: {
  icon?: string;
  children: React.ReactNode;
  danger?: boolean;
  onClick?: () => void;
  badge?: string;
}) {
  return (
    <button className={`menu-item${danger ? ' danger' : ''}`} onClick={onClick}>
      <span className="menu-icon">{icon ? <Icon name={icon} size={17} /> : null}</span>
      <span className="menu-label">{children}</span>
      {badge && <span className="menu-badge">{badge}</span>}
    </button>
  );
}

function onlyInTelegram(title: string) {
  toast(`«${title}» доступно только в официальном клиенте Telegram.`, 'info', 'Только в Telegram');
}

function ChatMenu({
  menu,
  chat,
  info,
  premium,
  onClose,
  onInfo,
}: {
  menu: { x: number; y: number; toward: 'top' | 'bottom' };
  chat: ChatItem;
  info: PeerInfo | null;
  premium: boolean;
  onClose: () => void;
  onInfo: () => void;
}) {
  const isAdmin = info?.isAdmin ?? false;
  const canPost = chat.kind !== 'channel' || chat.canPost !== false;

  if (chat.kind === 'user') {
    return (
      <MenuShell menu={menu} onClose={onClose}>
        <Item icon="bellOff">Отключить уведомления</Item>
        <Item icon="ban">Заблокировать</Item>
        <Item icon="trash" danger>
          Удалить контакт
        </Item>
        <Item icon="trash" danger>
          Удалить чат
        </Item>
        <div className="menu-sep" />
        <Item icon="lock" onClick={() => onlyInTelegram('Секретный чат')}>
          Секретный чат
        </Item>
        {premium ? (
          <Item icon="folder" onClick={onInfo}>
            Создать список
          </Item>
        ) : (
          <div className="menu-upsell" onClick={() => toast('Telegram Premium оформляется в официальном клиенте.', 'info')}>
            <Icon name="crown" size={14} /> Создать список — с Telegram Premium
          </div>
        )}
      </MenuShell>
    );
  }

  if (chat.kind === 'group' && !isAdmin) {
    return (
      <MenuShell menu={menu} onClose={onClose}>
        <Item icon="bellOff">Включить уведомления</Item>
        <Item icon="list" onClick={() => onlyInTelegram('Создать список')}>
          Создать список
        </Item>
        <Item icon="poll" onClick={() => onlyInTelegram('Создать опрос')}>
          Создать опрос
        </Item>
        <Item icon="flag">Пожаловаться</Item>
        <div className="menu-sep" />
        <Item icon="logout" danger>
          Покинуть группу
        </Item>
      </MenuShell>
    );
  }

  if (chat.kind === 'group') {
    return (
      <MenuShell menu={menu} onClose={onClose}>
        <Item icon="bellOff">Включить уведомления</Item>
        <div className="menu-sep" />
        <Item icon="list" onClick={() => onlyInTelegram('Создать список')}>
          Создать список
        </Item>
        <Item icon="poll" onClick={() => onlyInTelegram('Создать опрос')}>
          Создать опрос
        </Item>
        <Item icon="flag">Пожаловаться</Item>
        <div className="menu-sep" />
        <Item icon="logout" danger>
          Покинуть группу
        </Item>
        <div className="menu-sep" />
        <Item icon="shield" onClick={onInfo}>
          Настройки группы
        </Item>
      </MenuShell>
    );
  }

  return (
    <MenuShell menu={menu} onClose={onClose}>
      <Item icon="bellOff">Включить уведомления</Item>
      <Item icon="poll" onClick={() => onlyInTelegram('Проголосовать')}>
        Проголосовать
      </Item>
      {isAdmin && (
        <>
          <Item icon="poll" onClick={() => onlyInTelegram('Создать опрос')}>
            Создать опрос
          </Item>
          <Item icon="list" onClick={() => onlyInTelegram('Создать список')}>
            Создать список
          </Item>
        </>
      )}
      <Item icon="flag">Пожаловаться</Item>
      <div className="menu-sep" />
      {isAdmin ? (
        <Item icon="edit" onClick={onInfo}>
          Редактировать канал
        </Item>
      ) : (
        <Item icon="logout" danger>
          Покинуть канал
        </Item>
      )}
      {!canPost && (
        <p className="menu-note">
          Вы участник: писать в канале нельзя, комментировать можно в привязанном обсуждении.
        </p>
      )}
    </MenuShell>
  );
}

function MessageMenu({
  menu,
  chat,
  message,
  premium,
  myName,
  onClose,
  onTgLink,
}: {
  menu: { x: number; y: number; toward: 'top' | 'bottom' };
  chat: ChatItem;
  message: MessageItem;
  premium: boolean;
  myName: string;
  onClose: () => void;
  onTgLink: (target: { tg?: number | null; username?: string | null; url: string }) => void;
}) {
  const isGroup = chat.kind === 'group';
  const link = chat.username
    ? `https://t.me/${chat.username}/${message.id}`
    : `https://t.me/c/${chat.id}/${message.id}`;

  const react = (emoji: string) => {
    onClose();
    invoke('send_reaction', { peerId: chat.id, messageId: message.id, emoji })
      .then(() => toast(`Реакция ${emoji} отправлена`, 'success'))
      .catch((err) => toast(`Реакции недоступны в этом чате: ${err}`, 'error'));
  };

  const copy = (value: string, title: string) => {
    onClose();
    navigator.clipboard
      ?.writeText(value)
      .then(() => toast(title, 'success'))
      .catch(() => toast('Не удалось скопировать', 'error'));
  };

  return (
    <MenuShell menu={menu} onClose={onClose} width={238}>
      <div className="menu-reactions">
        {['👍', '❤️', '🔥', '🎉', '😁', '🤔', '👎'].map((emoji) => (
          <button key={emoji} onClick={() => react(emoji)}>
            {emoji}
          </button>
        ))}
      </div>
      <div className="menu-sep" />
      <Item icon="share" onClick={() => copy(link, 'Ссылка скопирована')}>
        Копировать ссылку
      </Item>
      <Item icon="copy" onClick={() => copy(message.text, 'Текст скопирован')}>
        Копировать текст
      </Item>
      <Item icon="edit" onClick={() => onlyInTelegram('Ответить')}>
        Ответить
      </Item>
      {!message.out && message.senderName && (
        <Item
          icon="at"
          onClick={() => {
            onTgLink({ username: message.senderName.replace(/\s/g, '_'), url: '' });
            onClose();
          }}
        >
          Упомянуть
        </Item>
      )}
      <div className="menu-sep" />
      <Item icon="edit" danger onClick={() => onlyInTelegram('Редактировать')}>
        Редактировать
      </Item>
      <Item icon="pin" onClick={() => onlyInTelegram('Закрепить')}>
        Закрепить
      </Item>
      <Item icon="trash" danger onClick={() => onlyInTelegram('Удалить')}>
        Удалить
      </Item>
      {isGroup && !message.out && (
        <Item icon="ban" danger onClick={() => onlyInTelegram('Заблокировать пользователя')}>
          Заблокировать
        </Item>
      )}
      {!premium && (
        <div className="menu-upsell" onClick={() => toast('Оформляется в официальном клиенте Telegram.', 'info')}>
          <Icon name="crown" size={14} /> Ещё функции — с Premium
        </div>
      )}
      <span className="menu-hidden-name">{myName}</span>
    </MenuShell>
  );
}

function ChatInfoSheet({
  chat,
  info,
  onClose,
  onTgLink,
}: {
  chat: ChatItem;
  info: PeerInfo | null;
  onClose: () => void;
  onTgLink: (target: { tg?: number | null; username?: string | null; url: string }) => void;
}) {
  const [storiesOpen, setStoriesOpen] = useState(false);
  const prefs = usePrefs();
  const isUser = chat.kind === 'user';
  const isChannel = chat.kind === 'channel';

  return createPortal(
    <div className="sheet-backdrop" onClick={onClose}>
      <aside className="sheet" onClick={(event) => event.stopPropagation()}>
        <header className="sheet-head">
          <button className="round-btn ghost" onClick={onClose} aria-label="Закрыть">
            <Icon name="close" size={16} />
          </button>
          <b>{isUser ? 'Профиль' : isChannel ? 'Информация о канале' : 'Информация о группе'}</b>
          <span className="sheet-spacer" />
        </header>
        <div className="sheet-scroll">
          <div className="sheet-hero">
            <Avatar
              peerId={chat.id}
              title={chat.title}
              size={96}
              premium={chat.premium}
              online={isUser ? chat.online : undefined}
            />
            <h2>
              {chat.title}
              {chat.verified && (
                <span className="verified" title="Подтверждённый аккаунт">
                  <Icon name="check" size={9} />
                </span>
              )}
            </h2>
            <p className="sheet-sub">{subtitleOf(chat, info)}</p>
            {info?.username && (
              <a
                className="sheet-username"
                href="#"
                onClick={(event) => {
                  event.preventDefault();
                  onTgLink({ username: info.username ?? null, url: `https://t.me/${info.username}` });
                }}
              >
                @{info.username}
              </a>
            )}
            {(isUser ? chat.premium || info?.premium : info?.premium) && (
              <span className="premium-badge">
                <Icon name="star" size={11} filled /> Telegram Premium
              </span>
            )}
            {prefs.showStories && isUser && (
              <button className="story-preview" onClick={() => setStoriesOpen(true)}>
                <span className="story-ring" />
                История
              </button>
            )}
          </div>

          <div className="sheet-rows">
            <button className="sheet-row" onClick={() => toast('Уведомления настроены в этом чате', 'success')}>
              <span className="sheet-row-icon">
                <Icon name={chat.muted ? 'bellOff' : 'bell'} size={17} />
              </span>
              <span>Уведомления</span>
              <Icon name="chevronRight" size={14} />
            </button>

            {isChannel && (
              <>
                <div className="sheet-row static">
                  <span className="sheet-row-icon">
                    <Icon name="users" size={17} />
                  </span>
                  <span>{info?.participants?.toLocaleString('ru-RU') ?? '—'} подписчиков</span>
                  <span className="sheet-flag">{isChannel ? 'канал' : 'группа'}</span>
                </div>
                {info?.linkedTitle && (
                  <div className="sheet-row static">
                    <span className="sheet-row-icon">
                      <Icon name="comment" size={17} />
                    </span>
                    <span>Обсуждение: {info.linkedTitle}</span>
                  </div>
                )}
                {info?.admins != null && (
                  <div className="sheet-row static">
                    <span className="sheet-row-icon">
                      <Icon name="shield" size={17} />
                    </span>
                    <span>Администраторы</span>
                    <span className="sheet-flag">{info.admins}</span>
                  </div>
                )}
                <div className="sheet-row static">
                  <span className="sheet-row-icon">
                    <Icon name="megaphone" size={17} />
                  </span>
                  <span>{info?.canPost ?? chat.canPost ? 'Писать могут все' : 'Писать могут только админы'}</span>
                </div>
              </>
            )}

            {chat.kind === 'group' && (
              <>
                <div className="sheet-row static">
                  <span className="sheet-row-icon">
                    <Icon name="users" size={17} />
                  </span>
                  <span>{info?.participants?.toLocaleString('ru-RU') ?? '—'} участников</span>
                </div>
                {info?.online != null && (
                  <div className="sheet-row static">
                    <span className="sheet-row-icon">
                      <Icon name="at" size={17} />
                    </span>
                    <span>{info.online} в сети</span>
                  </div>
                )}
              </>
            )}

            {isUser && (
              <div className="sheet-row static">
                <span className="sheet-row-icon">
                  <Icon name="clock" size={17} />
                </span>
                <span>{chat.online ? 'В сети' : 'Был(а) недавно'}</span>
                {chat.online && <span className="sheet-online" />}
              </div>
            )}

            {info?.isAdmin && (
              <button className="sheet-row" onClick={() => toast('Управление каналом — в официальном клиенте', 'info')}>
                <span className="sheet-row-icon">
                  <Icon name="edit" size={17} />
                </span>
                <span>{isChannel ? 'Редактировать канал' : 'Управление группой'}</span>
                <Icon name="chevronRight" size={14} />
              </button>
            )}
          </div>

          {info?.about && (
            <div className="sheet-block">
              <h3>О {isUser ? 'себе' : 'канале'}</h3>
              <p>{info.about}</p>
            </div>
          )}

          <div className="sheet-block">
            <h3>Статус</h3>
            <p className="hint">
              {info?.isAdmin
                ? 'Вы администратор — права управления действуют и в MacGram.'
                : isChannel
                  ? 'Вы подписчик: писать в канале нельзя, комментировать можно в обсуждении.'
                  : 'Вы участник. Функции управления доступны администраторам.'}
            </p>
          </div>
        </div>
      </aside>

      {storiesOpen && (
        <div className="story-modal" onClick={() => setStoriesOpen(false)}>
          <div className="story-card">
            <div className="story-bars">
              <span className="done" />
              <span />
              <span />
            </div>
            <div className="story-body">
              <Avatar peerId={chat.id} title={chat.title} size={40} premium={chat.premium} />
              <div>
                <b>{chat.title}</b>
                <small>недавно</small>
              </div>
            </div>
            <div className="story-empty">
              <Icon name="image" size={34} />
              <p>Истории доступны только в официальном клиенте Telegram.</p>
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}

export function openSmartLink(
  url: string,
  onTgLink: (target: { tg?: number | null; username?: string | null; url: string }) => void,
) {
  const tg = url.match(/t\.me\/(?:c\/)?(\d+)/);
  const username = url.match(/^(?:https?:\/\/)?(?:t\.me|telegram\.me)\/([A-Za-z0-9_]{3,32})\/?$/);
  if (tg || username || url.startsWith('tg://')) {
    onTgLink({ tg: tg ? Number(tg[1]) : null, username: username ? username[1] : null, url });
    return;
  }
  import('../api').then(({ api }) => api.app.openExternal(url));
}

export { hueOf, formatDay, formatTime, EMOJI_PACKS, LottieFile };
