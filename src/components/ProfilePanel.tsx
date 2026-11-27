import type { Profile } from '../types';
import { Avatar } from './Avatar';
import { Icon } from './Icons';

type Props = {
  profile?: Profile;
  onClose: () => void;
};

export function ProfilePanel({ profile, onClose }: Props) {
  if (!profile) return null;

  return (
    <section className="profile-panel">
      <header>
        <span>Профиль</span>
        <button className="round-btn ghost" onClick={onClose} aria-label="Закрыть профиль">
          <Icon name="close" size={16} />
        </button>
      </header>
      <div className="profile-hero">
        <Avatar peerId={profile.id} title={profile.name} size={72} premium={profile.premium} />
        <h2>{profile.name}</h2>
        {profile.username && <p>@{profile.username}</p>}
        {profile.premium && <span className="premium-badge">Telegram Premium</span>}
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
      </dl>
    </section>
  );
}
