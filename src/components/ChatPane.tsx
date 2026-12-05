import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { invoke } from '@tauri-apps/api/core';
import type { BotButton, ChatItem, MessageEntity, MessageItem, PeerInfo, StoryPeer } from '../types';
import { api, formatDay, formatSize, formatTime } from '../api';
import { Icon } from './Icons';
import { Avatar } from './Avatar';
import { MessageList, StickerMedia, LottieFile, useDraft, hueOf } from './MessageList';
import { BotKeyboard, GiftCard } from './Gift';
import { EmojiPicker, RichText, type PremiumPack } from '../rich';
import { parseArticle } from '../format';
import { usePrefs } from '../prefs';
import { useZapi } from '../zapi';
import { toast } from '../toast';
import { EMOJI_PACKS } from '../emoji';

type Props = {
  chat: ChatItem | null;
  chats: ChatItem[];
  messages: MessageItem[];
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  premium: boolean;
  myName: string;
  stories: StoryPeer[];
  onSend: (text: string, options?: { entities?: MessageEntity[]; replyTo?: number | null }) => void;
  onSendFile: (path: string) => void;
  onStory: (peerId: string) => void;
  onLoadMore: () => void;
  onBack: () => void;
  onSettings: () => void;
  onBotButton: (message: MessageItem, data: string) => void;
  onTgLink: (target: { tg?: number | null; username?: string | null; url: string }) => void;
  onOpenPeer: (info: PeerInfo, chat: ChatItem) => void;
  onEditMessage: (message: MessageItem, text: string, entities: MessageEntity[]) => Promise<void>;
  onDeleteMessage: (message: MessageItem) => Promise<void>;
  onForwardMessage: (message: MessageItem, targetId: string) => Promise<void>;
  onPinMessage: (message: MessageItem) => Promise<void>;
};

const PREMIUM_FEATURES = [
  'Анимированные и премиум-эмодзи в статусе',
  'Стикеры и реакции из платных паков',
  'Свои папки чатов с иконками',
  'Увеличенные лимиты и приоритет загрузки',
];

export function ChatPane({
  chat,
  chats,
  messages,
  loading,
  loadingMore,
  hasMore,
  premium,
  myName,
  stories,
  onSend,
  onSendFile,
  onStory,
  onLoadMore,
  onBack,
  onSettings,
  onBotButton,
  onTgLink,
  onOpenPeer,
  onEditMessage,
  onDeleteMessage,
  onForwardMessage,
  onPinMessage,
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
  const [replyTo, setReplyTo] = useState<MessageItem | null>(null);
  const [editing, setEditing] = useState<MessageItem | null>(null);
  const [forwarding, setForwarding] = useState<MessageItem | null>(null);
  const typingAt = useRef(0);
  const zapi = useZapi(chat?.kind === 'user' ? chat.id : null);

  useEffect(() => {
    const open = () => setSearchOpen(true);
    window.addEventListener('macgram:search-chat', open);
    return () => window.removeEventListener('macgram:search-chat', open);
  }, []);

  useEffect(() => {
    setSearchOpen(false);
    setQuery('');
    setInfoOpen(false);
    setEmojiOpen(false);
    setMenu(null);
    setReplyTo(null);
    setEditing(null);
    setForwarding(null);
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
        <div className="empty-topbar">
          <button
            className="round-btn ghost glass"
            onClick={onSettings}
            aria-label="Настройки"
            title="Настройки (⌘,)"
          >
            <Icon name="sliders" size={17} />
          </button>
        </div>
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
  const botKeyboard =
    [...messages].reverse().find((message) => message.keyboard && message.keyboard.length)?.keyboard ?? null;
  const subtitle = subtitleOf(chat, info);
  const hasStory = stories.some((story) => story.peerId === chat.id);

  const notifyTyping = () => {
    const now = Date.now();
    if (now - typingAt.current < 3000) return;
    typingAt.current = now;
    api.messages.typing(chat.id).catch(() => undefined);
  };

  const renderMedia = (message: MessageItem) => (
    <MediaView
      peerId={chat.id}
      message={message}
      animated={prefs.animatedStickers}
      onToast={(text) => toast(text, 'error')}
    />
  );

  const renderGift = (message: MessageItem) => <GiftCard peerId={chat.id} message={message} />;

  const pressButton = (message: MessageItem, button: BotButton) => {
    switch (button.kind) {
      case 'webapp':
        if (button.url) {
          api.app
            .openMiniApp(button.url, button.text)
            .then((ok) => {
              if (!ok) openSmartLink(button.url!, onTgLink);
            })
            .catch(() => openSmartLink(button.url!, onTgLink));
        }
        break;
      case 'copy':
        if (button.data) {
          void navigator.clipboard
            ?.writeText(button.data)
            .then(() => toast('Скопировано', 'success'))
            .catch(() => toast('Не удалось скопировать', 'error'));
        }
        break;
      case 'url':
        if (button.url) openSmartLink(button.url, onTgLink);
        break;
      case 'disabled':
        break;
      default:
        if (button.data) onBotButton(message, button.data);
        else if (button.url) openSmartLink(button.url, onTgLink);
        break;
    }
  };

  const renderButtons = (message: MessageItem) =>
    message.buttons.length ? (
      <div className="bot-buttons">
        {message.buttons.map((row, index) => (
          <div className="bot-row" key={index}>
            {row.map((button, buttonIndex) => (
              <button
                key={buttonIndex}
                className={`bot-button${button.kind === 'webapp' ? ' webapp' : ''}`}
                disabled={button.kind === 'disabled'}
                onClick={() => pressButton(message, button)}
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
            <span
              className={`chat-avatar-wrap${hasStory ? ' has-story' : ''}`}
              onClick={(event) => {
                if (!hasStory) return;
                event.stopPropagation();
                onStory(chat.id);
              }}
              title={hasStory ? 'Открыть истории' : undefined}
            >
              <Avatar
                peerId={chat.id}
                title={chat.title}
                size={38}
                premium={chat.premium}
                online={chat.kind === 'user' ? chat.online : undefined}
              />
            </span>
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
          <button
            className="round-btn ghost glass chat-settings"
            onClick={onSettings}
            aria-label="Настройки"
            title="Настройки (⌘,)"
          >
            <Icon name="sliders" size={17} />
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
          renderGift={renderGift}
          renderButtons={renderButtons}
          onMessageMenu={(event, message) => {
            event.preventDefault();
            setMenu({ x: event.clientX, y: event.clientY, toward: 'top', message });
          }}
        />
      </div>

      <div className="chat-footer">
        {botKeyboard && (
          <BotKeyboard
            rows={botKeyboard}
            onPress={(button) => {
              if (button.kind === 'webapp' && button.url) {
                api.app
                  .openMiniApp(button.url, button.text)
                  .catch(() => openSmartLink(button.url!, onTgLink));
              } else {
                onSend(button.text);
              }
            }}
          />
        )}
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
            onTgLink={onTgLink}
            replyTo={replyTo}
            editing={editing}
            onCancelContext={() => {
              setReplyTo(null);
              setEditing(null);
            }}
            onEdit={(text, entities) => {
              if (editing) void onEditMessage(editing, text, entities);
              setEditing(null);
            }}
            onTyping={notifyTyping}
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
              onReply={(message) => {
                setReplyTo(message);
                setEditing(null);
              }}
              onEdit={(message) => {
                setEditing(message);
                setReplyTo(null);
              }}
              onDelete={(message) => void onDeleteMessage(message)}
              onForward={(message) => setForwarding(message)}
              onPin={(message) => void onPinMessage(message)}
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

      {infoOpen && (
        <ChatInfoSheet
          chat={chat}
          info={info}
          onClose={() => setInfoOpen(false)}
          onTgLink={onTgLink}
          onStory={onStory}
        />
      )}

      {forwarding && (
        <ForwardSheet
          chats={chats}
          onClose={() => setForwarding(null)}
          onForward={(targetId) => {
            void onForwardMessage(forwarding, targetId);
            setForwarding(null);
          }}
        />
      )}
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

function useMemoArticle(text: string, enabled: boolean) {
  return useMemo(
    () => (enabled ? parseArticle(text) : { text, entities: [] as MessageEntity[] }),
    [text, enabled],
  );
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
  onTgLink,
  replyTo,
  editing,
  onCancelContext,
  onEdit,
  onTyping,
}: {
  peerId: string;
  onSend: (text: string, options?: { entities?: MessageEntity[]; replyTo?: number | null }) => void;
  onAttach: (path: string) => void;
  emojiOpen: boolean;
  setEmojiOpen: (value: boolean) => void;
  premiumPacks: PremiumPack[];
  onPremium: () => void;
  onToast: (text: string) => void;
  onTgLink: (target: { tg?: number | null; username?: string | null; url: string }) => void;
  replyTo: MessageItem | null;
  editing: MessageItem | null;
  onCancelContext: () => void;
  onEdit: (text: string, entities: MessageEntity[]) => void;
  onTyping: () => void;
}) {
  const prefs = usePrefs();
  const [text, setText, clear] = useDraft(peerId, prefs.saveDrafts);
  const [busy, setBusy] = useState(false);
  const [attachOpen, setAttachOpen] = useState(false);
  const [article, setArticle] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const preview = useMemoArticle(text, article);

  useEffect(() => {
    if (!editing) return;
    setText(editing.text);
    requestAnimationFrame(() => {
      field.current?.focus();
      if (field.current) {
        field.current.style.height = '0px';
        field.current.style.height = `${Math.min(field.current.scrollHeight, 140)}px`;
      }
    });
  }, [editing?.id]);

  useEffect(() => {
    if (!attachOpen) return;
    const close = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (target.closest('.attach-menu') || target.closest('.attach-wrap')) return;
      setAttachOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAttachOpen(false);
    };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', escape);
    };
  }, [attachOpen]);

  const pickFiles = async (mode: 'files' | 'media' | 'documents') => {
    if (busy) return;
    setAttachOpen(false);
    setBusy(true);
    try {
      const { open } = await import('@tauri-apps/plugin-dialog');
      const filters =
        mode === 'media'
          ? [
              {
                name: 'Фото и видео',
                extensions: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'bmp', 'mp4', 'mov', 'mkv', 'webm', 'avi'],
              },
            ]
          : mode === 'documents'
            ? [
                {
                  name: 'Документы',
                  extensions: ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'csv', 'rtf', 'zip', 'rar', '7z'],
                },
              ]
            : undefined;
      const selected = await open({
        multiple: mode !== 'media',
        directory: false,
        title:
          mode === 'media' ? 'Отправить фото и видео' : mode === 'documents' ? 'Отправить документы' : 'Отправить файлы',
        filters,
      });
      const paths = Array.isArray(selected) ? selected : typeof selected === 'string' ? [selected] : [];
      for (const path of paths) onAttach(path);
    } catch (err) {
      onToast(String(err));
    } finally {
      setBusy(false);
    }
  };

  const openWallet = () => {
    setAttachOpen(false);
    api.app.openExternal('https://t.me/wallet').catch((err) => onToast(String(err)));
    toast('Открываю Wallet в Telegram', 'info', 'Wallet');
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

  const wrapSelection = (start: string, end = start) => {
    const element = field.current;
    const from = element?.selectionStart ?? text.length;
    const to = element?.selectionEnd ?? from;
    const selected = text.slice(from, to) || 'текст';
    const next = text.slice(0, from) + start + selected + end + text.slice(to);
    setText(next);
    requestAnimationFrame(() => {
      if (!element) return;
      element.focus();
      element.setSelectionRange(from + start.length, from + start.length + selected.length);
      grow();
    });
  };

  const quoteSelection = () => {
    const element = field.current;
    const from = element?.selectionStart ?? text.length;
    const lineStart = text.lastIndexOf('\n', Math.max(0, from - 1)) + 1;
    const next = `${text.slice(0, lineStart)}> ${text.slice(lineStart)}`;
    setText(next);
    requestAnimationFrame(() => {
      if (!element) return;
      element.focus();
      element.setSelectionRange(from + 2, from + 2);
      grow();
    });
  };

  const submit = () => {
    if (!text.trim()) return;
    const parsed = article ? parseArticle(text) : { text, entities: [] as MessageEntity[] };
    if (!parsed.text.trim()) return;
    if (editing) {
      onEdit(parsed.text, parsed.entities);
    } else {
      onSend(parsed.text, { entities: parsed.entities, replyTo: replyTo?.id ?? null });
    }
    clear();
    onCancelContext();
    setEmojiOpen(false);
    setAttachOpen(false);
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
      {(replyTo || editing) && (
        <div className={`composer-context${editing ? ' edit' : ' reply'}`}>
          <span className="composer-context-bar" />
          <div className="composer-context-text">
            <b>
              {editing
                ? 'Редактирование'
                : replyTo?.out
                  ? 'Ответ себе'
                  : `Ответ · ${replyTo?.senderName || 'собеседник'}`}
            </b>
            <small>{((editing ?? replyTo)?.text || 'Медиа').slice(0, 140)}</small>
          </div>
          <button
            type="button"
            className="round-btn ghost tiny"
            onClick={onCancelContext}
            aria-label="Отменить"
            title="Отменить"
          >
            <Icon name="close" size={12} />
          </button>
        </div>
      )}
      {article && (
        <div className="format-bar" role="toolbar" aria-label="Форматирование статьи">
          <button type="button" onClick={() => wrapSelection('**')} title="Жирный">
            <b>B</b>
          </button>
          <button type="button" onClick={() => wrapSelection('__')} title="Курсив">
            <i>I</i>
          </button>
          <button type="button" onClick={() => wrapSelection('^^')} title="Подчёркнутый">
            <u>U</u>
          </button>
          <button type="button" onClick={() => wrapSelection('~~')} title="Зачёркнутый">
            <s>S</s>
          </button>
          <button type="button" onClick={() => wrapSelection('`')} title="Код">
            <span className="format-mono">{'</>'}</span>
          </button>
          <button type="button" onClick={quoteSelection} title="Цитата">
            <span className="format-quote">❝</span>
          </button>
          <button type="button" onClick={() => wrapSelection('||')} title="Спойлер">
            <span className="format-spoiler">Aa</span>
          </button>
          <button type="button" onClick={() => wrapSelection('[', '](https://)')} title="Ссылка">
            <Icon name="link" size={15} />
          </button>
          <span className="format-hint">Markdown · Telegram</span>
        </div>
      )}
      {article && preview.text.trim() && (
        <div className="article-preview">
          <div className="article-preview-head">Предпросмотр статьи</div>
          <RichText
            text={preview.text}
            entities={preview.entities}
            largeEmoji={prefs.largeEmoji}
            onTgLink={onTgLink}
            onToast={onToast}
          />
        </div>
      )}
      {emojiOpen && (
        <EmojiPicker
          onPick={insert}
          onClose={() => setEmojiOpen(false)}
          premiumPacks={premiumPacks}
          onPremium={onPremium}
        />
      )}
      <div className="composer-field">
        <div className={`attach-wrap${attachOpen ? ' open' : ''}`}>
          <button
            type="button"
            className="composer-icon"
            onClick={() => setAttachOpen((value) => !value)}
            disabled={busy}
            aria-label="Прикрепить"
            aria-expanded={attachOpen}
            title="Прикрепить"
          >
            <Icon name="paperclip" size={20} />
          </button>
          {attachOpen && (
            <div className="attach-menu" role="menu">
              <div className="attach-head">Прикрепить</div>
              <button type="button" className="attach-item" onClick={() => pickFiles('files')}>
                <span className="attach-icon">
                  <Icon name="file" size={17} />
                </span>
                <span className="attach-item-text">
                  <b>Файлы</b>
                  <small>любой файл с компьютера</small>
                </span>
              </button>
              <button type="button" className="attach-item" onClick={() => pickFiles('media')}>
                <span className="attach-icon">
                  <Icon name="image" size={17} />
                </span>
                <span className="attach-item-text">
                  <b>Медиа</b>
                  <small>фото и видео</small>
                </span>
              </button>
              <button type="button" className="attach-item" onClick={() => pickFiles('documents')}>
                <span className="attach-icon">
                  <Icon name="folder" size={17} />
                </span>
                <span className="attach-item-text">
                  <b>Документы</b>
                  <small>PDF, Office, архивы</small>
                </span>
              </button>
              <button type="button" className="attach-item wallet" onClick={openWallet}>
                <span className="attach-icon">
                  <Icon name="star" size={17} />
                </span>
                <span className="attach-item-text">
                  <b>Wallet</b>
                  <small>Telegram Wallet и Stars</small>
                </span>
              </button>
            </div>
          )}
        </div>
        <button
          type="button"
          className={`composer-icon article-toggle${article ? ' active' : ''}`}
          onClick={() => setArticle((value) => !value)}
          aria-label="Режим статьи"
          title="Режим статьи: форматирование текста"
        >
          Aa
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
            onTyping();
            grow();
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              if (editing || replyTo) onCancelContext();
              else setEmojiOpen(false);
            }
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
  onReply,
  onEdit,
  onDelete,
  onForward,
  onPin,
}: {
  menu: { x: number; y: number; toward: 'top' | 'bottom' };
  chat: ChatItem;
  message: MessageItem;
  premium: boolean;
  myName: string;
  onClose: () => void;
  onTgLink: (target: { tg?: number | null; username?: string | null; url: string }) => void;
  onReply: (message: MessageItem) => void;
  onEdit: (message: MessageItem) => void;
  onDelete: (message: MessageItem) => void;
  onForward: (message: MessageItem) => void;
  onPin: (message: MessageItem) => void;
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
      <Item
        icon="edit"
        onClick={() => {
          onReply(message);
          onClose();
        }}
      >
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
      <Item
        icon="share"
        onClick={() => {
          onForward(message);
          onClose();
        }}
      >
        Переслать
      </Item>
      {message.out && (
        <Item
          icon="edit"
          onClick={() => {
            onEdit(message);
            onClose();
          }}
        >
          Редактировать
        </Item>
      )}
      <Item
        icon="pin"
        onClick={() => {
          onPin(message);
          onClose();
        }}
      >
        Закрепить
      </Item>
      <Item
        icon="trash"
        danger
        onClick={() => {
          onDelete(message);
          onClose();
        }}
      >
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
  onStory,
}: {
  chat: ChatItem;
  info: PeerInfo | null;
  onClose: () => void;
  onTgLink: (target: { tg?: number | null; username?: string | null; url: string }) => void;
  onStory: (peerId: string) => void;
}) {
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
              <button
                className="story-preview"
                onClick={() => {
                  onClose();
                  onStory(chat.id);
                }}
              >
                <span className="story-ring" />
                Смотреть истории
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
    </div>,
    document.body,
  );
}

function ForwardSheet({
  chats,
  onClose,
  onForward,
}: {
  chats: ChatItem[];
  onClose: () => void;
  onForward: (targetId: string) => void;
}) {
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const list = chats
    .filter((chat) => !needle || chat.title.toLowerCase().includes(needle))
    .slice(0, 60);

  return createPortal(
    <div className="sheet-backdrop" onClick={onClose}>
      <aside className="sheet forward-sheet" onClick={(event) => event.stopPropagation()}>
        <header className="sheet-head">
          <button className="round-btn ghost" onClick={onClose} aria-label="Закрыть">
            <Icon name="close" size={16} />
          </button>
          <b>Переслать сообщение</b>
          <span className="sheet-spacer" />
        </header>
        <label className="search-field forward-search">
          <input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Куда переслать"
            spellCheck={false}
          />
        </label>
        <div className="sheet-scroll">
          {list.map((chat) => (
            <button key={chat.id} className="forward-row" onClick={() => onForward(chat.id)}>
              <Avatar peerId={chat.id} title={chat.title} size={38} premium={chat.premium} />
              <span className="forward-row-text">
                <b>{chat.title}</b>
                <small>{chat.kind === 'user' ? 'личный чат' : chat.kind === 'group' ? 'группа' : 'канал'}</small>
              </span>
              <Icon name="chevronRight" size={14} />
            </button>
          ))}
          {!list.length && <p className="hint">Ничего не найдено</p>}
        </div>
      </aside>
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
