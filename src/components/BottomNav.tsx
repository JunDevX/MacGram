import type { CSSProperties } from 'react';
import type { Profile, Section } from '../types';
import { Avatar } from './Avatar';
import { Icon } from './Icons';

type Props = {
  section: Section;
  unread: number;
  profile?: Profile;
  onSelect: (section: Section) => void;
};

const TABS: Array<{ id: Section; label: string; icon: string }> = [
  { id: 'chats', label: 'Чаты', icon: 'chat' },
  { id: 'settings', label: 'Настройки', icon: 'sliders' },
  { id: 'profile', label: 'Профиль', icon: 'user' },
];

export function BottomNav({ section, unread, profile, onSelect }: Props) {
  const index = Math.max(0, TABS.findIndex((tab) => tab.id === section));
  const style = { '--nav-index': index } as CSSProperties;

  return (
    <nav className="bottom-nav" style={style}>
      <span className="nav-indicator" aria-hidden="true" />
      {TABS.map((tab) => (
        <button
          key={tab.id}
          className={`nav-tab${tab.id === section ? ' active' : ''}`}
          onClick={() => onSelect(tab.id)}
          aria-current={tab.id === section ? 'page' : undefined}
        >
          <span className="nav-icon">
            {tab.id === 'profile' ? (
              <Avatar
                peerId={profile?.id ?? 'me'}
                title={profile?.name ?? 'Профиль'}
                size={21}
                className="nav-avatar"
              />
            ) : (
              <Icon name={tab.icon} size={20} />
            )}
            {tab.id === 'chats' && unread > 0 && <i className="nav-badge">{unread > 99 ? '99+' : unread}</i>}
          </span>
          <span>{tab.label}</span>
        </button>
      ))}
    </nav>
  );
}
