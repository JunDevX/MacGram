import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ChatItem, FolderItem, Prefs, StoryPeer, UpdateInfo } from '../types';
import { formatListDate } from '../api';
import { Avatar } from './Avatar';
import { Icon } from './Icons';
import { UpdateBanner } from './UpdateBanner';
import { useZapi } from '../zapi';
import { toast } from '../toast';

type SmartFolder = 'personal' | 'groups' | 'channels' | 'unread';
type FolderKey = 'all' | number | SmartFolder;

type Props = {
  chats: ChatItem[];
  archived: ChatItem[];
  archiveOpen: boolean;
  archiveLoading: boolean;
  folders: FolderItem[];
  activeId: string | null;
  network: 'online' | 'syncing' | 'offline';
  update: UpdateInfo | null;
  updateProgress: number | null;
  downloading: boolean;
  prefs: Prefs;
  stories: StoryPeer[];
  onSelect: (id: string) => void;
  onStory: (peerId: string) => void;
  onSettings: () => void;
  onInstall: () => void;
  onDismissUpdate: () => void;
  onArchiveToggle: (open: boolean) => void;
  onArchiveChat: (id: string, archived: boolean) => void;
};

const SMART_FOLDERS: Array<{ key: SmartFolder; label: string; icon: string }> = [
  { key: 'personal', label: 'Личные', icon: 'user' },
  { key: 'groups', label: 'Группы', icon: 'users' },
  { key: 'channels', label: 'Каналы', icon: 'megaphone' },
  { key: 'unread', label: 'Непрочитанные', icon: 'at' },
];

function matchesSmart(chat: ChatItem, folder: SmartFolder): boolean {
  if (folder === 'personal') return chat.kind === 'user';
  if (folder === 'groups') return chat.kind === 'group';
  if (folder === 'channels') return chat.kind === 'channel';
  return chat.unread > 0;
}

function matchesFolder(chat: ChatItem, folder: FolderItem): boolean {
  if (folder.includePeers.includes(chat.id)) return true;
  if (folder.excludePeers.includes(chat.id)) return false;
  if (folder.excludeMuted && chat.muted) return false;
  if (folder.excludeRead && chat.unread === 0) return false;
  if (chat.kind === 'user') return folder.contacts || folder.nonContacts;
  if (chat.kind === 'group') return folder.groups;
  return folder.broadcasts;
}

function ZapiFlame({ peerId }: { peerId: string }) {
  const days = useZapi(peerId);
  const [hover, setHover] = useState(false);
  if (!days) return null;
  return (
    <span
      className={`zapi${hover ? ' hover' : ''}`}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      title={`Ваш zapi: ${days} дней подряд`}
    >
      <span className="zapi-flame">
        <Icon name="flame" size={12} filled={false} strokeWidth={1.6} />
      </span>
      <span className="zapi-label">{days >= 30 ? 'Ваш zapi' : `Ваш zapi · ${days}`}</span>
    </span>
  );
}

function ChatRow({
  chat,
  active,
  onClick,
  onContext,
}: {
  chat: ChatItem;
  active: boolean;
  onClick: () => void;
  onContext: (event: React.MouseEvent) => void;
}) {
  const isPrivate = chat.kind === 'user';
  return (
    <button
      className={`chat-row${active ? ' active' : ''}${chat.pinned ? ' pinned' : ''}`}
      onClick={onClick}
      onContextMenu={onContext}
    >
      <Avatar
        peerId={chat.id}
        title={chat.title}
        size={52}
        premium={chat.premium}
        online={isPrivate ? chat.online : undefined}
      />
      <span className="chat-body">
        <span className="chat-line">
          <span className="chat-name">{chat.title}</span>
          {chat.verified && (
            <span className="verified" title="Подтверждённый аккаунт">
              <Icon name="check" size={8} />
            </span>
          )}
          {chat.muted && <Icon name="bellOff" size={12} className="chat-muted" />}
        </span>
        <span className="chat-line preview-line">
          <span className="chat-preview">{chat.preview || 'Нет сообщений'}</span>
          {chat.kind === 'user' && <ZapiFlame peerId={chat.id} />}
        </span>
      </span>
      <span className="chat-side">
        <span className="chat-date">{formatListDate(chat.date)}</span>
        {chat.unread > 0 ? (
          <span className={`badge${chat.muted ? ' muted' : ''}`}>{chat.unread > 99 ? '99+' : chat.unread}</span>
        ) : chat.pinned ? (
          <Icon name="pin" size={12} className="chat-pin" />
        ) : null}
      </span>
    </button>
  );
}

export function Sidebar({
  chats,
  archived,
  archiveOpen,
  archiveLoading,
  folders,
  activeId,
  network,
  update,
  updateProgress,
  downloading,
  prefs,
  stories,
  onSelect,
  onStory,
  onSettings,
  onInstall,
  onDismissUpdate,
  onArchiveToggle,
  onArchiveChat,
}: Props) {
  const [query, setQuery] = useState('');
  const [folder, setFolder] = useState<FolderKey>('all');
  const [menu, setMenu] = useState<{ chat: ChatItem; x: number; y: number } | null>(null);
  const [indicator, setIndicator] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });
  const tabsRef = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const focus = () => {
      searchRef.current?.focus();
      searchRef.current?.select();
    };
    window.addEventListener('macgram:search-chats', focus);
    return () => window.removeEventListener('macgram:search-chats', focus);
  }, []);

  useEffect(() => {
    if (typeof folder === 'number' && !folders.some((item) => item.id === folder)) setFolder('all');
  }, [folders, folder]);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    window.addEventListener('click', close);
    window.addEventListener('resize', close);
    window.addEventListener('keydown', close);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('resize', close);
      window.removeEventListener('keydown', close);
    };
  }, [menu]);

  const tabs = useMemo(() => {
    if (folders.length) {
      return [
        { key: 'all' as FolderKey, label: 'Все чаты', icon: null as string | null, emoji: null as string | null },
        ...folders.map((item) => ({
          key: item.id as FolderKey,
          label: item.title || 'Папка',
          icon: null as string | null,
          emoji: item.emoticon || null,
        })),
      ];
    }
    return [
      { key: 'all' as FolderKey, label: 'Все чаты', icon: null as string | null, emoji: null as string | null },
      ...SMART_FOLDERS.map((item) => ({
        key: item.key as FolderKey,
        label: item.label,
        icon: item.icon as string | null,
        emoji: null as string | null,
      })),
    ];
  }, [folders]);

  useLayoutEffect(() => {
    const host = tabsRef.current;
    if (!host) return;
    let frame = 0;
    const measure = () => {
      const button = host.querySelector<HTMLElement>(`[data-folder="${String(folder)}"]`);
      if (!button) return;
      setIndicator({ left: button.offsetLeft, width: button.offsetWidth, ready: true });
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    measure();
    schedule();
    const observer = new ResizeObserver(schedule);
    observer.observe(host);
    for (const tab of host.querySelectorAll<HTMLElement>('.folder-tab')) observer.observe(tab);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [folder, tabs]);

  const matches = (chat: ChatItem) => {
    if (folder === 'all') return true;
    if (typeof folder === 'number') {
      const found = folders.find((item) => item.id === folder);
      return found ? matchesFolder(chat, found) : true;
    }
    return matchesSmart(chat, folder);
  };

  const countFor = (key: FolderKey) => {
    let sum = 0;
    for (const chat of chats) {
      let hit = false;
      if (key === 'all') hit = true;
      else if (typeof key === 'number') {
        const found = folders.find((entry) => entry.id === key);
        hit = found ? matchesFolder(chat, found) : false;
      } else hit = matchesSmart(chat, key);
      if (!hit) continue;
      if (key === 'all' && prefs.hideMutedInUnread && chat.muted && chat.unread > 0) continue;
      sum += chat.unread;
    }
    return sum;
  };

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const sorted = [...chats]
      .filter(matches)
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.date - a.date);
    if (!needle) return sorted;
    return sorted.filter(
      (chat) => chat.title.toLowerCase().includes(needle) || chat.preview.toLowerCase().includes(needle),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chats, query, folder, folders]);

  const visible = archiveOpen ? archived : filtered;
  const activeFolder = typeof folder === 'number' ? folders.find((item) => item.id === folder) : null;

  const unavailable = (label: string) =>
    toast(`«${label}» меняется только в официальном клиенте Telegram.`, 'info', label);

  return (
    <div className="chats-view">
      {update?.available && (
        <UpdateBanner
          info={update}
          progress={updateProgress}
          downloading={downloading}
          onInstall={onInstall}
          onDismiss={onDismissUpdate}
        />
      )}

      <header className="sidebar-top">
        <div className="sidebar-title">
          <span className="sidebar-heading">{network === 'syncing' ? 'Обновляем' : network === 'offline' ? 'Нет сети' : 'Чаты'}</span>
          <span className={`network-dot ${network}`} title={network} />
          <button className="sidebar-action" onClick={onSettings} aria-label="Настройки" title="Настройки">
            <Icon name="sliders" size={18} />
          </button>
        </div>
        <label className="search-field">
          <input
            ref={searchRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Поиск"
            spellCheck={false}
          />
          {query && (
            <button className="search-clear" onClick={() => setQuery('')} aria-label="Очистить">
              <Icon name="close" size={11} />
            </button>
          )}
        </label>
      </header>

      {prefs.showStories && stories.length > 0 && (
        <div className="stories-rail" aria-label="Истории">
          {stories.slice(0, 24).map((story) => (
            <button
              key={story.peerId}
              className={`story-chip${story.unread ? ' unread' : ' seen'}`}
              onClick={() => onStory(story.peerId)}
              title={`${story.title} · ${story.count} ${story.count === 1 ? 'история' : 'историй'}`}
            >
              <span className="story-chip-ring">
                <Avatar peerId={story.peerId} title={story.title} size={46} />
              </span>
              <span className="story-chip-name">{story.title}</span>
            </button>
          ))}
        </div>
      )}

      <div className="folder-tabs" role="tablist" aria-label="Папки чатов" ref={tabsRef}>
        {tabs.map((item) => {
          const unread = countFor(item.key);
          return (
            <button
              key={String(item.key)}
              data-folder={String(item.key)}
              role="tab"
              aria-selected={folder === item.key}
              className={`folder-tab${folder === item.key ? ' active' : ''}`}
              onClick={() => {
                setFolder(item.key);
                if (archiveOpen) onArchiveToggle(false);
              }}
              title={item.label}
            >
              {item.emoji && <span className="folder-emoji">{item.emoji}</span>}
              {item.icon && <Icon name={item.icon} size={13} />}
              <span>{item.label}</span>
              {unread > 0 && <i>{unread > 99 ? '99+' : unread}</i>}
            </button>
          );
        })}
        <span
          className={`folder-indicator${indicator.ready ? ' ready' : ''}`}
          style={{ left: indicator.left, width: indicator.width }}
          aria-hidden="true"
        />
      </div>

      <div className="chat-list" ref={scroller} key={String(folder)}>
        {!archiveOpen && archived.length > 0 && (
          <button className="archive-row" onClick={() => onArchiveToggle(true)}>
            <span className="archive-icon">
              <Icon name="archive" size={15} />
            </span>
            <span className="archive-text">Архив</span>
            <span className="archive-count">{archived.length}</span>
          </button>
        )}
        {archiveOpen && (
          <button className="archive-row back" onClick={() => onArchiveToggle(false)}>
            <Icon name="chevronLeft" size={14} />
            <span className="archive-text">Все чаты</span>
          </button>
        )}

        {archiveOpen && archiveLoading && (
          <div className="chat-empty">
            <span className="spinner" /> Загружаем архив…
          </div>
        )}

        {visible.map((chat) => (
          <ChatRow
            key={chat.id}
            chat={chat}
            active={chat.id === activeId}
            onClick={() => onSelect(chat.id)}
            onContext={(event) => {
              event.preventDefault();
              setMenu({ chat, x: event.clientX, y: event.clientY });
            }}
          />
        ))}

        {!visible.length && !(archiveOpen && archiveLoading) && (
          <div className="chat-empty">
            {archiveOpen
              ? 'В архиве пока пусто'
              : query
                ? 'Ничего не найдено'
                : folder === 'unread'
                  ? 'Все чаты прочитаны'
                  : network === 'offline'
                    ? 'Нет подключения к Telegram'
                    : network === 'syncing'
                      ? 'Обновляем список чатов…'
                      : activeFolder
                        ? `В папке «${activeFolder.title}» пока пусто`
                        : 'Здесь пока нет чатов'}
          </div>
        )}
      </div>

      {menu && (
        <div
          className="context-menu chat-menu unfold"
          style={{ left: Math.min(menu.x, window.innerWidth - 250), top: Math.min(menu.y, window.innerHeight - 280) }}
          onClick={(event) => event.stopPropagation()}
        >
          <button onClick={() => { onSelect(menu.chat.id); setMenu(null); }}>
            <Icon name="chat" size={16} /> Открыть
          </button>
          <button
            onClick={() => {
              const inArchive = archiveOpen || archived.some((chat) => chat.id === menu.chat.id);
              onArchiveChat(menu.chat.id, !inArchive);
              setMenu(null);
            }}
          >
            <Icon name="archive" size={16} />{' '}
            {archiveOpen || archived.some((chat) => chat.id === menu.chat.id)
              ? 'Вернуть из архива'
              : 'В архив'}
          </button>
          <button onClick={() => { unavailable(menu.chat.muted ? 'Включить уведомления' : 'Без звука'); setMenu(null); }}>
            <Icon name={menu.chat.muted ? 'bell' : 'bellOff'} size={16} />{' '}
            {menu.chat.muted ? 'Включить уведомления' : 'Без звука'}
          </button>
          <button onClick={() => { unavailable(menu.chat.pinned ? 'Открепить' : 'Закрепить'); setMenu(null); }}>
            <Icon name="pin" size={16} /> {menu.chat.pinned ? 'Открепить' : 'Закрепить'}
          </button>
          <button onClick={() => { unavailable('Отметить прочитанным'); setMenu(null); }}>
            <Icon name="check" size={16} /> Отметить прочитанным
          </button>
          <div className="context-sep" />
          <button className="danger" onClick={() => { unavailable('Удалить чат'); setMenu(null); }}>
            <Icon name="trash" size={16} /> Удалить чат
          </button>
        </div>
      )}
    </div>
  );
}
