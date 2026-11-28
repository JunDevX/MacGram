import { api } from '../api';
import { Avatar } from './Avatar';
import { Icon } from './Icons';
import type { Profile } from '../types';

type Props = {
  build: string;
  onSettings: () => void;
  settingsOpen: boolean;
  profile?: Profile;
  onProfile: () => void;
  unread: number;
};

export function TitleBar({ build, onSettings, settingsOpen, profile, onProfile, unread }: Props) {
  return (
    <header className="titlebar" data-tauri-drag-region>
      <div className="traffic">
        <button className="light close" onClick={() => api.win.close()} aria-label="Закрыть">
          <Icon name="close" size={8} />
        </button>
        <button className="light min" onClick={() => api.win.minimize()} aria-label="Свернуть">
          <Icon name="minimize" size={8} />
        </button>
        <button className="light max" onClick={() => api.win.toggleMaximize()} aria-label="Развернуть">
          <Icon name="maximize" size={8} />
        </button>
      </div>

      <div className="titlebar-center" data-tauri-drag-region>
        <div className="titlebar-brand">
          <span className="titlebar-logo">
            <Icon name="send" size={13} filled />
          </span>
          <span>MacGram</span>
          <span className="titlebar-build">build: {build}</span>
        </div>
      </div>

      <div className="titlebar-tools">
        {profile && (
          <button className="titlebar-profile" onClick={onProfile} title="Профиль">
            <Avatar peerId={profile.id} title={profile.name} size={22} />
            <span>{profile.name.split(' ')[0]}</span>
            {unread > 0 && <i>{unread > 99 ? '99+' : unread}</i>}
          </button>
        )}
        <button
          className={`round-btn ghost${settingsOpen ? ' active' : ''}`}
          onClick={onSettings}
          aria-label="Настройки"
          title="Настройки"
        >
          <Icon name="sliders" size={16} />
        </button>
      </div>
    </header>
  );
}
