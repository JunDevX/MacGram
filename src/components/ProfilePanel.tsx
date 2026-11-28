import { useState } from 'react';
import type { AccentId, Prefs, Profile, Settings, ThemeMode } from '../types';
import { setPrefs } from '../prefs';
import { ACCENTS } from '../theme';
import { Avatar } from './Avatar';
import { Icon } from './Icons';
import { toast } from '../toast';
import { openSmartLink } from './ChatPane';

type Props = {
  profile?: Profile;
  settings: Settings;
  prefs: Prefs;
  online: boolean;
  onOpenSettings: () => void;
  onOpenTheme: () => void;
  onLogout: () => void;
  onBio: (value: string) => void;
  onThemeMode: (mode: ThemeMode) => void;
};

export function ProfilePanel({
  profile,
  settings,
  prefs,
  online,
  onOpenSettings,
  onOpenTheme,
  onLogout,
  onBio,
  onThemeMode,
}: Props) {
  const [bioOpen, setBioOpen] = useState(false);
  const [bio, setBio] = useState(prefs.bio);

  if (!profile) {
    return (
      <section className="profile-panel">
        <header className="sidebar-top">
          <div className="sidebar-title">
            <span>Профиль</span>
          </div>
        </header>
        <p className="panel-empty">Профиль появится после входа в аккаунт.</p>
      </section>
    );
  }

  const accent = ACCENTS.find((item) => item.id === prefs.accent);
  const neon = `linear-gradient(160deg, ${accent?.swatch ?? '#4fae4e'}, #1b2a22)`;

  return (
    <section className="profile-panel">
      <div className="profile-hero" style={{ background: neon }}>
        <div className="profile-hero-glow" />
        <div className="profile-hero-bar">
          <span>Профиль</span>
          <button className="round-btn ghost on-dark" onClick={onOpenSettings} aria-label="Настройки">
            <Icon name="sliders" size={16} />
          </button>
        </div>
        <div className="profile-avatar-wrap">
          <Avatar peerId={profile.id} title={profile.name} size={92} premium={profile.premium} online={online} />
          {prefs.showStories && <span className="story-ring large" aria-hidden="true" />}
        </div>
        <h2>
          {profile.name}
          {profile.premium && <span className="verified star" title="Telegram Premium"><Icon name="star" size={8} filled /></span>}
        </h2>
        {profile.username && (
          <a
            className="profile-username"
            href="#"
            onClick={(event) => {
              event.preventDefault();
              openSmartLink(`https://t.me/${profile.username}`, () => toast('Ссылка скопирована', 'success'));
            }}
          >
            @{profile.username}
          </a>
        )}
        <div className="profile-chips">
          {profile.phone && (
            <a className="chip" href={`tel:${profile.phone}`}>
              <Icon name="phone" size={13} /> {profile.phone}
            </a>
          )}
          <span className={`chip${online ? ' active' : ''}`}>
            <i className={`status-dot${online ? ' on' : ''}`} />
            {online ? 'в сети' : 'не в сети'}
          </span>
          {profile.premium && (
            <span className="chip premium">
              <Icon name="crown" size={13} /> Premium
            </span>
          )}
        </div>
      </div>

      <div className="profile-body">
        <div className="profile-actions">
          <button className="profile-action" onClick={() => setBioOpen(true)}>
            <Icon name="edit" size={18} />
            <span>Статус</span>
          </button>
          <button className="profile-action" onClick={onOpenSettings}>
            <Icon name="sliders" size={18} />
            <span>Настройки</span>
          </button>
          <button className="profile-action" onClick={onOpenTheme}>
            <Icon name="palette" size={18} />
            <span>Тема</span>
          </button>
          <button className="profile-action" onClick={() => toast('Друзья — это ваши контакты Telegram', 'info')}>
            <Icon name="users" size={18} />
            <span>Друзья</span>
          </button>
        </div>

        <div className="profile-bio">
          <span>Статус</span>
          <p>{prefs.bio || 'Нажмите, чтобы добавить статус'}</p>
          <button className="round-btn ghost tiny" onClick={() => setBioOpen(true)} aria-label="Изменить статус">
            <Icon name="edit" size={13} />
          </button>
        </div>

        <div className="profile-section">
          <h3>Оформление</h3>
          <div className="profile-card">
            <div className="settings-row split">
              <div>
                <b>Тема</b>
                <small>{{ system: 'Системная', light: 'Светлая', dark: 'Тёмная' }[settings.themeMode]}</small>
              </div>
              <div className="segmented small">
                {(['system', 'light', 'dark'] as ThemeMode[]).map((mode) => (
                  <button
                    key={mode}
                    className={settings.themeMode === mode ? 'active' : ''}
                    onClick={() => onThemeMode(mode)}
                    title={{ system: 'Системная', light: 'Светлая', dark: 'Тёмная' }[mode]}
                  >
                    <Icon name={mode === 'system' ? 'monitor' : mode === 'light' ? 'sun' : 'moon'} size={15} />
                  </button>
                ))}
              </div>
            </div>
            <div className="settings-row split">
              <div>
                <b>Цвет темы</b>
                <small>{accent?.label ?? 'Зелёная'}</small>
              </div>
              <div className="accent-dots">
                {ACCENTS.map((item) => (
                  <button
                    key={item.id}
                    className={`accent-dot${prefs.accent === item.id ? ' active' : ''}`}
                    style={{ background: item.swatch }}
                    onClick={() => setPrefs({ accent: item.id as AccentId })}
                    aria-label={item.label}
                    title={item.label}
                  />
                ))}
              </div>
            </div>
            <div className="settings-row split">
              <div>
                <b>Аватары</b>
                <small>Круглые или квадратные со скруглением</small>
              </div>
              <div className="segmented small">
                <button className={prefs.avatarShape === 'round' ? 'active' : ''} onClick={() => setPrefs({ avatarShape: 'round' })}>
                  <span className="shape-demo round" /> Круг
                </button>
                <button className={prefs.avatarShape === 'squircle' ? 'active' : ''} onClick={() => setPrefs({ avatarShape: 'squircle' })}>
                  <span className="shape-demo squircle" /> Скругл.
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="profile-section">
          <h3>Аккаунт</h3>
          <button className="profile-row" onClick={onOpenSettings}>
            <Icon name="shield" size={18} />
            <span>Конфиденциальность и безопасность</span>
            <Icon name="chevronRight" size={14} />
          </button>
          <button className="profile-row" onClick={onOpenTheme}>
            <Icon name="palette" size={18} />
            <span>Конструктор тем</span>
            <Icon name="chevronRight" size={14} />
          </button>
          <button className="profile-row" onClick={() => toast('ID аккаунта: ' + profile.id, 'info', 'Аккаунт')}>
            <Icon name="at" size={18} />
            <span>Ваш ID</span>
            <small>{profile.id}</small>
          </button>
          <button className="profile-row danger" onClick={onLogout}>
            <Icon name="logout" size={18} />
            <span>Выйти из аккаунта</span>
          </button>
        </div>
      </div>

      {bioOpen && (
        <div className="sheet-backdrop" onClick={() => setBioOpen(false)}>
          <div className="dialog" onClick={(event) => event.stopPropagation()}>
            <h2>Изменить статус</h2>
            <p className="hint">Статус виден рядом с вашим именем в профиле и в чатах.</p>
            <textarea
              value={bio}
              maxLength={140}
              autoFocus
              placeholder="Например: работаю над MacGram"
              onChange={(event) => setBio(event.target.value)}
            />
            <div className="dialog-actions">
              <button className="pill-btn soft" onClick={() => setBioOpen(false)}>
                Отмена
              </button>
              <button
                className="pill-btn primary"
                onClick={() => {
                  onBio(bio.trim());
                  setBioOpen(false);
                  toast('Статус сохранён', 'success');
                }}
              >
                Сохранить
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
