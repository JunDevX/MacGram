import type { Profile } from '../types';
import { Avatar } from './Avatar';
import { Icon } from './Icons';

type Props = {
  profile?: Profile;
  onOpenSettings: () => void;
  onLogout: () => void;
};

export function ProfilePanel({ profile, onOpenSettings, onLogout }: Props) {
  if (!profile) {
    return (
      <section className="profile-panel">
        <header className="panel-header">
          <h2>Профиль</h2>
        </header>
        <p className="panel-empty">Профиль загрузится после входа в аккаунт.</p>
      </section>
    );
  }

  return (
    <section className="profile-panel">
      <header className="panel-header">
        <h2>Профиль</h2>
      </header>

      <div className="profile-hero">
        <Avatar peerId={profile.id} title={profile.name} size={96} premium={profile.premium} />
        <h3>{profile.name}</h3>
        {profile.username && <p>@{profile.username}</p>}
        {profile.premium && (
          <span className="premium-badge">
            <Icon name="star" size={11} filled /> Telegram Premium
          </span>
        )}
      </div>

      <div className="profile-actions">
        <button className="pill-btn soft" onClick={onOpenSettings}>
          <Icon name="sliders" size={15} /> Настройки
        </button>
        <button className="pill-btn soft danger" onClick={onLogout}>
          <Icon name="logout" size={15} /> Выйти
        </button>
      </div>

      <dl className="profile-details">
        {profile.phone && (
          <>
            <dt>Телефон</dt>
            <dd>{profile.phone}</dd>
          </>
        )}
        <dt>ID</dt>
        <dd>{profile.id}</dd>
        <dt>Статус</dt>
        <dd>{profile.premium ? 'Premium' : 'Обычный аккаунт'}</dd>
      </dl>

      <p className="profile-note">MacGram NIGHTLY · Telegram-клиент в эстетике macOS</p>
    </section>
  );
}
