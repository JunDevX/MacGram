import { useState } from 'react';
import type { Prefs, ProxyConfig, Settings as SettingsModel, ThemeMode } from '../types';
import { ACCENTS } from '../theme';
import { toast } from '../toast';
import { Icon } from './Icons';

type Props = {
  settings: SettingsModel;
  prefs: Prefs;
  onSave: (patch: Partial<SettingsModel>) => Promise<void>;
  onPrefs: (patch: Partial<Prefs>) => void;
  onClose: () => void;
};

const THEMES: Array<{ id: ThemeMode; label: string; icon: string }> = [
  { id: 'system', label: 'Системная', icon: 'monitor' },
  { id: 'light', label: 'Светлая', icon: 'sun' },
  { id: 'dark', label: 'Тёмная', icon: 'moon' },
];

export function QuickSettings({ settings, prefs, onSave, onPrefs, onClose }: Props) {
  const [kind, setKind] = useState<ProxyConfig['type']>(settings.proxy?.type ?? 'socks5');
  const [host, setHost] = useState(settings.proxy?.host ?? '');
  const [port, setPort] = useState(String(settings.proxy?.port ?? 1080));
  const [username, setUsername] = useState(settings.proxy?.username ?? '');
  const [password, setPassword] = useState(settings.proxy?.password ?? '');
  const [secret, setSecret] = useState(settings.proxy?.secret ?? '');
  const [saving, setSaving] = useState(false);

  const saveProxy = async () => {
    const portNumber = Number(port);
    if (!host.trim() || !Number.isFinite(portNumber) || portNumber < 1 || portNumber > 65535) {
      toast('Проверьте адрес и порт прокси', 'error', 'Прокси');
      return;
    }
    setSaving(true);
    try {
      await onSave({
        proxy: {
          type: kind,
          host: host.trim(),
          port: portNumber,
          username: username.trim() || undefined,
          password: password || undefined,
          secret: kind === 'mtproxy' ? secret.trim() || undefined : undefined,
        },
      });
      toast('Прокси сохранён, переподключаемся', 'success');
    } finally {
      setSaving(false);
    }
  };

  const disableProxy = async () => {
    await onSave({ proxy: null });
    setHost('');
    setPort('1080');
    setUsername('');
    setPassword('');
    setSecret('');
    toast('Прокси отключён', 'success');
  };

  return (
    <div className="quick-overlay" onClick={onClose}>
      <div className="quick-panel" onClick={(event) => event.stopPropagation()} role="dialog" aria-label="Настройки">
        <header className="quick-header">
          <h2>Настройки</h2>
          <button className="round-btn ghost" onClick={onClose} aria-label="Закрыть">
            <Icon name="close" size={14} />
          </button>
        </header>

        <div className="quick-body">
          <section className="quick-section">
            <h3>Тема</h3>
            <div className="quick-themes">
              {THEMES.map((theme) => (
                <button
                  key={theme.id}
                  className={`quick-theme${settings.themeMode === theme.id ? ' active' : ''}`}
                  onClick={() => void onSave({ themeMode: theme.id })}
                >
                  <span className={`theme-preview ${theme.id}`}>
                    <span className="tp-side" />
                    <span className="tp-main">
                      <i />
                      <i />
                    </span>
                  </span>
                  <span>
                    <Icon name={theme.icon} size={13} /> {theme.label}
                  </span>
                </button>
              ))}
            </div>
          </section>

          <section className="quick-section">
            <h3>Цвет темы</h3>
            <div className="quick-accent">
              {ACCENTS.map((accent) => (
                <button
                  key={accent.id}
                  className={`quick-accent-dot${prefs.accent === accent.id ? ' active' : ''}`}
                  style={{ background: accent.swatch }}
                  onClick={() => onPrefs({ accent: accent.id })}
                  aria-label={accent.label}
                  title={accent.label}
                >
                  {prefs.accent === accent.id && <Icon name="check" size={12} />}
                </button>
              ))}
            </div>
          </section>

          <section className="quick-section">
            <h3>Прокси</h3>
            <div className="quick-proxy">
              <div className="quick-row">
                <label className="field">
                  <span>Тип</span>
                  <select value={kind} onChange={(event) => setKind(event.target.value as ProxyConfig['type'])}>
                    <option value="socks5">SOCKS5</option>
                    <option value="mtproxy">MTProxy</option>
                  </select>
                </label>
                <label className="field grow">
                  <span>Хост</span>
                  <input value={host} onChange={(event) => setHost(event.target.value)} placeholder="127.0.0.1" spellCheck={false} />
                </label>
                <label className="field port">
                  <span>Порт</span>
                  <input
                    value={port}
                    onChange={(event) => setPort(event.target.value.replace(/\D/g, ''))}
                    inputMode="numeric"
                    placeholder="1080"
                  />
                </label>
              </div>
              <div className="quick-row">
                <label className="field grow">
                  <span>Логин</span>
                  <input value={username} onChange={(event) => setUsername(event.target.value)} spellCheck={false} />
                </label>
                <label className="field grow">
                  <span>Пароль</span>
                  <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} />
                </label>
              </div>
              {kind === 'mtproxy' && (
                <label className="field">
                  <span>Секрет MTProxy</span>
                  <input value={secret} onChange={(event) => setSecret(event.target.value)} spellCheck={false} />
                </label>
              )}
              <div className="quick-actions">
                <button className="pill-btn primary" onClick={() => void saveProxy()} disabled={saving}>
                  {saving ? 'Сохраняем…' : 'Сохранить прокси'}
                </button>
                {settings.proxy && (
                  <button className="pill-btn soft danger" onClick={() => void disableProxy()}>
                    Отключить
                  </button>
                )}
              </div>
              <p className="hint">
                {settings.proxy
                  ? `Сейчас включён ${settings.proxy.type === 'mtproxy' ? 'MTProxy' : 'SOCKS5'}: ${settings.proxy.host}:${settings.proxy.port}`
                  : 'Прокси выключен — подключение идёт напрямую.'}
              </p>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
