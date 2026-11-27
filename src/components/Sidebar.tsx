import { useMemo, useState } from 'react';
import type { ChatItem, Profile, UpdateInfo } from '../types';
import { formatListDate } from '../api';
import { Avatar } from './Avatar';
import { Icon } from './Icons';
import { UpdateBanner } from './UpdateBanner';

type Props = {
  chats: ChatItem[];
  activeId: string | null;
  profile?: Profile;
  update: UpdateInfo | null;
  updateProgress: number | null;
  downloading: boolean;
  onSelect: (id: string) => void;
  onSettings: () => void;
  onInstall: () => void;
  onDismissUpdate: () => void;
};

export function Sidebar({
  chats,
  activeId,
  profile,
  update,
  updateProgress,
  downloading,
  onSelect,
  onSettings,
  onInstall,
  onDismissUpdate,
}: Props) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const sorted = [...chats].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.date - a.date);
    if (!needle) return sorted;
    return sorted.filter((chat) => chat.title.toLowerCase().includes(needle));
  }, [chats, query]);

  const totalUnread = chats.reduce((sum, chat) => sum + chat.unread, 0);

  return (
    <aside className="sidebar">
      {update?.available && (
        <UpdateBanner
          info={update}
          progress={updateProgress}
          downloading={downloading}
          onInstall={onInstall}
          onDismiss={onDismissUpdate}
        />
      )}

      <div className="sidebar-top">
        <div className="sidebar-title">
          <span>Чаты</span>
          {totalUnread > 0 && <em>{totalUnread}</em>}
        </div>
        <label className="search-field">
          <Icon name="search" size={14} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Поиск"
            spellCheck={false}
          />
          {query && (
            <button className="round-btn ghost tiny" onClick={() => setQuery('')} aria-label="Очистить">
              <Icon name="close" size={10} />
            </button>
          )}
        </label>
      </div>

      <div className="chat-list">
        {filtered.map((chat) => (
          <button
            key={chat.id}
            className={`chat-row${chat.id === activeId ? ' active' : ''}`}
            onClick={() => onSelect(chat.id)}
          >
            <Avatar peerId={chat.id} title={chat.title} size={42} premium={chat.premium} />
            <div className="chat-body">
              <div className="chat-line">
                <span className="chat-name">{chat.title}</span>
                {chat.pinned && <Icon name="pin" size={11} className="chat-pin" />}
                <span className="chat-date">{formatListDate(chat.date)}</span>
              </div>
              <div className="chat-line">
                <span className="chat-preview">{chat.preview || 'Нет сообщений'}</span>
                {chat.unread > 0 && <span className={`badge${chat.muted ? ' muted' : ''}`}>{chat.unread}</span>}
              </div>
            </div>
          </button>
        ))}
        {!filtered.length && <div className="chat-empty">Ничего не найдено</div>}
      </div>

      <footer className="sidebar-footer">
        <button className="profile-chip" onClick={onSettings}>
          <Avatar peerId={profile?.id ?? 'me'} title={profile?.name ?? 'Профиль'} size={32} premium={profile?.premium} />
          <span className="profile-text">
            <b>{profile?.name ?? 'Профиль'}</b>
            <small>{profile?.premium ? 'Telegram Premium' : profile?.username ? `@${profile.username}` : 'Настройки'}</small>
          </span>
        </button>
        <button className="round-btn ghost" onClick={onSettings} aria-label="Настройки">
          <Icon name="sliders" size={16} />
        </button>
      </footer>
    </aside>
  );
}
