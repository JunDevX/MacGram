import { useEffect, useMemo, useState } from 'react';
import type { ChatItem, FolderItem, UpdateInfo } from '../types';
import { formatListDate } from '../api';
import { Avatar } from './Avatar';
import { Icon } from './Icons';
import { UpdateBanner } from './UpdateBanner';

type SmartFolder = 'personal' | 'groups' | 'channels' | 'unread';
type FolderKey = 'all' | number | SmartFolder;

type Props = {
  chats: ChatItem[];
  folders: FolderItem[];
  activeId: string | null;
  network: 'online' | 'syncing' | 'offline';
  update: UpdateInfo | null;
  updateProgress: number | null;
  downloading: boolean;
  onSelect: (id: string) => void;
  onInstall: () => void;
  onDismissUpdate: () => void;
};

const SMART_FOLDERS: Array<{ key: SmartFolder; label: string }> = [
  { key: 'personal', label: 'Личные' },
  { key: 'groups', label: 'Группы' },
  { key: 'channels', label: 'Каналы' },
  { key: 'unread', label: 'Непрочитанные' },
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

export function Sidebar({
  chats,
  folders,
  activeId,
  network,
  update,
  updateProgress,
  downloading,
  onSelect,
  onInstall,
  onDismissUpdate,
}: Props) {
  const [query, setQuery] = useState('');
  const [folder, setFolder] = useState<FolderKey>('all');

  useEffect(() => {
    if (typeof folder === 'number' && !folders.some((item) => item.id === folder)) setFolder('all');
  }, [folders, folder]);

  const tabs = useMemo(() => {
    const all = { key: 'all' as FolderKey, label: 'Все', icon: null as string | null };
    if (folders.length) {
      return [
        all,
        ...folders.map((item) => ({
          key: item.id as FolderKey,
          label: item.title || 'Папка',
          icon: item.emoticon || null,
        })),
      ];
    }
    return [all, ...SMART_FOLDERS.map((item) => ({ key: item.key as FolderKey, label: item.label, icon: null }))];
  }, [folders]);

  const matches = (chat: ChatItem) => {
    if (folder === 'all') return true;
    if (typeof folder === 'number') {
      const found = folders.find((item) => item.id === folder);
      return found ? matchesFolder(chat, found) : true;
    }
    return matchesSmart(chat, folder);
  };

  const unreadByKey = useMemo(() => {
    const result = new Map<FolderKey, number>();
    for (const item of tabs) {
      let sum = 0;
      for (const chat of chats) {
        if (item.key === 'all') {
          sum += chat.unread;
        } else if (typeof item.key === 'number') {
          const found = folders.find((entry) => entry.id === item.key);
          if (found && matchesFolder(chat, found)) sum += chat.unread;
        } else if (matchesSmart(chat, item.key)) {
          sum += chat.unread;
        }
      }
      result.set(item.key, sum);
    }
    return result;
  }, [chats, folders, tabs]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const sorted = [...chats]
      .filter(matches)
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.date - a.date);
    if (!needle) return sorted;
    return sorted.filter((chat) => chat.title.toLowerCase().includes(needle));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chats, query, folder, folders]);

  const totalUnread = chats.reduce((sum, chat) => sum + chat.unread, 0);
  const activeFolder = typeof folder === 'number' ? folders.find((item) => item.id === folder) : null;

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
          <span>{network === 'syncing' ? 'Обновляем…' : network === 'offline' ? 'Нет сети' : 'Чаты'}</span>
          {totalUnread > 0 && <em>{totalUnread}</em>}
          <span className={`network-dot ${network}`} title={network} />
        </div>
        <label className="search-field">
          <Icon name="search" size={15} />
          <input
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

      <div className="folder-tabs" role="tablist" aria-label="Папки чатов">
        {tabs.map((item) => {
          const unread = unreadByKey.get(item.key) ?? 0;
          return (
            <button
              key={String(item.key)}
              role="tab"
              aria-selected={folder === item.key}
              className={`folder-tab${folder === item.key ? ' active' : ''}`}
              onClick={() => setFolder(item.key)}
              title={item.label}
            >
              {item.icon && <span className="folder-emoji">{item.icon}</span>}
              {item.label}
              {unread > 0 && <i>{unread > 99 ? '99+' : unread}</i>}
            </button>
          );
        })}
      </div>

      <div className="chat-list">
        {filtered.map((chat) => (
          <button
            key={chat.id}
            className={`chat-row${chat.id === activeId ? ' active' : ''}${chat.pinned ? ' pinned' : ''}`}
            onClick={() => onSelect(chat.id)}
          >
            <Avatar peerId={chat.id} title={chat.title} size={48} premium={chat.premium} />
            <div className="chat-body">
              <div className="chat-line">
                <span className="chat-name">{chat.title}</span>
                {chat.verified && (
                  <span className="verified" title="Подтверждённый аккаунт">
                    <Icon name="check" size={8} />
                  </span>
                )}
                {chat.muted && <Icon name="bellOff" size={12} className="chat-muted" />}
                <span className="chat-date">{formatListDate(chat.date)}</span>
              </div>
              <div className="chat-line">
                <span className="chat-preview">{chat.preview || 'Нет сообщений'}</span>
                {chat.unread > 0 ? (
                  <span className={`badge${chat.muted ? ' muted' : ''}`}>{chat.unread > 99 ? '99+' : chat.unread}</span>
                ) : (
                  chat.pinned && <Icon name="pin" size={11} className="chat-pin" />
                )}
              </div>
            </div>
          </button>
        ))}
        {!filtered.length && (
          <div className="chat-empty">
            {query
              ? 'Ничего не найдено'
              : folder === 'unread'
                ? 'Все чаты прочитаны'
                : network === 'offline'
                  ? 'Нет подключения к Telegram'
                  : network === 'syncing'
                    ? 'Обновляем список чатов…'
                    : activeFolder
                      ? `В папке «${activeFolder.title}» пока пусто`
                      : 'В этой папке пока пусто'}
          </div>
        )}
      </div>
    </div>
  );
}
