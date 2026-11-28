import { useRef, useState } from 'react';
import type { Profile, ProxyConfig, Settings as SettingsModel, ThemeMode } from '../types';
import { APP_BUILD, REPO_URL } from '../constants';
import { api } from '../api';
import { parseTelegramTheme } from '../theme';
import { Avatar } from './Avatar';
import { Icon } from './Icons';

type Props = {
  settings: SettingsModel;
  profile?: Profile;
  onSave: (patch: Partial<SettingsModel>) => Promise<void>;
  onLogout: () => void;
  onClose: () => void;
  onCheckUpdates: () => Promise<void>;
  onToast: (text: string) => void;
};

const THEMES: Array<{ id: ThemeMode; label: string; icon: string }> = [
  { id: 'system', label: 'Системная', icon: 'monitor' },
  { id: 'light', label: 'Светлая', icon: 'sun' },
  { id: 'dark', label: 'Тёмная', icon: 'moon' },
];

export function Settings({ settings, profile, onSave, onLogout, onClose, onCheckUpdates, onToast }: Props) {
  const [host, setHost] = useState(settings.proxy?.host ?? '');
  const [port, setPort] = useState(String(settings.proxy?.port ?? 1080));
  const [username, setUsername] = useState(settings.proxy?.username ?? '');
  const [password, setPassword] = useState(settings.proxy?.password ?? '');
  const [kind, setKind] = useState<ProxyConfig['type']>(settings.proxy?.type ?? 'socks5');
  const [secret, setSecret] = useState(settings.proxy?.secret ?? '');
  const [proxyLink, setProxyLink] = useState('');
  const [builder, setBuilder] = useState<Record<string, string>>({});
  const [themeLink, setThemeLink] = useState('');
  const [themeError, setThemeError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  const applyThemeText = async (text: string) => {
    const parsed = parseTelegramTheme(text);
    if (!parsed) {
      setThemeError('Не удалось распознать тему. Проверьте файл или ссылку.');
      return;
    }
    setThemeError('');
    await onSave({ telegramTheme: parsed });
    setThemeLink('');
    onToast(`Тема «${parsed.name}» применена`);
  };

  const importProxyLink = () => {
    const value = proxyLink.trim();
    if (!value.startsWith('tg://proxy?')) {
      onToast('Ссылка должна начинаться с tg://proxy?');
      return;
    }
    const params = new URLSearchParams(value.slice('tg://proxy?'.length));
    const server = params.get('server')?.trim() ?? '';
    const portValue = Number(params.get('port') ?? '');
    const secretValue = (params.get('secret') ?? '').trim().replace(/^(dd|ee)/i, '');
    if (!server || !Number.isFinite(portValue) || portValue < 1 || portValue > 65535 || !secretValue) {
      onToast('В ссылке нет server, port или secret');
      return;
    }
    setKind(secretValue ? 'mtproxy' : 'socks5');
    setHost(server);
    setPort(String(portValue));
    setSecret(secretValue);
    onToast('Данные прокси подставлены — нажмите «Сохранить прокси»');
  };

  const saveProxy = async () => {
    const portNumber = Number(port);
    if (!host.trim() || !Number.isFinite(portNumber) || portNumber < 1 || portNumber > 65535) {
      onToast('Проверьте адрес и порт прокси');
      return;
    }
    const config: ProxyConfig = {
      type: kind,
      host: host.trim(),
      port: portNumber,
      username: username.trim() || undefined,
      password: password || undefined,
      secret: kind === 'mtproxy' ? secret.trim() || undefined : undefined,
    };
    await onSave({ proxy: config });
    onToast('Прокси сохранён, переподключаемся');
  };

  const disableProxy = async () => {
    await onSave({ proxy: null });
    setHost('');
    setPort('1080');
    setUsername('');
    setPassword('');
    setSecret('');
    onToast('Прокси отключён');
  };

  return (
    <section className="settings-view">
      <header className="settings-header">
        <button className="round-btn ghost" onClick={onClose} aria-label="Назад">
          <Icon name="chevronLeft" size={17} />
        </button>
        <h2>Настройки</h2>
      </header>

      <div className="settings-scroll">
        {profile && (
          <div className="settings-section">
            <h3>Аккаунт</h3>
            <div className="settings-card profile-card">
              <Avatar peerId={profile.id} title={profile.name} size={52} premium={profile.premium} />
              <div className="profile-info">
                <b>{profile.name}</b>
                <small>{profile.username ? `@${profile.username}` : profile.phone ?? 'Telegram'}</small>
                <span className={`premium-status${profile.premium ? ' active' : ''}`}>
                  <Icon name="star" size={11} filled />{' '}
                  {profile.premium ? 'Telegram Premium активен' : 'Telegram Premium не активен'}
                </span>
              </div>
            </div>
          </div>
        )}

        <div className="settings-section">
          <h3>Оформление</h3>
          <div className="settings-card">
            <div className="segmented">
              {THEMES.map((theme) => (
                <button
                  key={theme.id}
                  className={settings.themeMode === theme.id ? 'active' : ''}
                  onClick={() => onSave({ themeMode: theme.id })}
                >
                  <Icon name={theme.icon} size={14} />
                  {theme.label}
                </button>
              ))}
            </div>

            <div className="settings-row split">
              <div>
                <b>Тема из Telegram</b>
                <small>
                  {settings.telegramTheme
                    ? `Активна: ${settings.telegramTheme.name}`
                    : 'Светлая или тёмная тема из мессенджера'}
                </small>
              </div>
              {settings.telegramTheme && (
                <button className="pill-btn soft" onClick={() => onSave({ telegramTheme: null })}>
                  Сбросить
                </button>
              )}
            </div>

            <div className="theme-import">
              <input
                ref={fileInput}
                type="file"
                accept=".attheme,.tdesktop-theme,.txt,text/plain"
                hidden
                onChange={async (event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  await applyThemeText(await file.text());
                  event.target.value = '';
                }}
              />
              <button className="pill-btn soft" onClick={() => fileInput.current?.click()}>
                <Icon name="palette" size={14} /> Импорт файла темы
              </button>
              <div className="theme-link">
                <input
                  value={themeLink}
                  onChange={(event) => setThemeLink(event.target.value)}
                  placeholder="tg://theme/… или base64"
                  spellCheck={false}
                />
                <button
                  className="round-btn ghost"
                  onClick={() => applyThemeText(themeLink)}
                  aria-label="Применить тему"
                >
                  <Icon name="check" size={15} />
                </button>
              </div>
              {themeError && <p className="field-error">{themeError}</p>}

              <div className="theme-builder">
                {[
                  ['windowBg', 'Фон'],
                  ['sideBarBg', 'Сайдбар'],
                  ['windowFg', 'Текст'],
                  ['msgOutBg', 'Исходящие'],
                  ['windowActiveTextFg', 'Акцент'],
                ].map(([key, label]) => (
                  <label className="field" key={key}>
                    <span>{label}</span>
                    <input
                      type="color"
                      value={builder[key] ?? '#202028'}
                      onChange={(event) => setBuilder({ ...builder, [key]: event.target.value })}
                    />
                  </label>
                ))}
                <button
                  className="pill-btn primary"
                  onClick={async () => {
                    const theme = {
                      name: 'Своя тема',
                      colors: Object.fromEntries(
                        Object.entries(builder).map(([key, value]) => [key, value.replace('#', '').toUpperCase()]),
                      ),
                    };
                    await onSave({ telegramTheme: theme });
                    onToast('Своя тема применена');
                  }}
                >
                  <Icon name="palette" size={14} /> Применить свою тему
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="settings-section">
          <h3>Сеть</h3>
          <div className="settings-card">
            <div className="settings-row split">
              <div>
                <b>Прокси</b>
                <small>Подключение к Telegram через SOCKS5 или MTProxy</small>
              </div>
              <span className={`state-dot${settings.proxy ? ' on' : ''}`}>
                {settings.proxy ? 'включён' : 'выключен'}
              </span>
            </div>

            <div className="field-row">
              <label className="field grow">
                <span>Тип</span>
                <select value={kind} onChange={(event) => setKind(event.target.value as ProxyConfig['type'])}>
                  <option value="socks5">SOCKS5</option>
                  <option value="mtproxy">MTProxy</option>
                </select>
              </label>
            </div>

            <div className="field-row">
              <label className="field grow">
                <span>Хост</span>
                <input
                  value={host}
                  onChange={(event) => setHost(event.target.value)}
                  placeholder="127.0.0.1"
                  spellCheck={false}
                />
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

            <div className="field-row">
              <label className="field grow">
                <span>Логин</span>
                <input
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  placeholder="необязательно"
                  spellCheck={false}
                />
              </label>
              <label className="field grow">
                <span>Пароль</span>
                <input
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="необязательно"
                />
              </label>
            </div>

            {kind === 'mtproxy' && (
              <label className="field">
                <span>Секрет MTProxy</span>
                <input
                  value={secret}
                  onChange={(event) => setSecret(event.target.value)}
                  placeholder="hex-строка из ключа прокси"
                  spellCheck={false}
                />
              </label>
            )}

            <div className="field-row">
              <label className="field grow">
                <span>Ссылка на прокси</span>
                <input
                  value={proxyLink}
                  onChange={(event) => setProxyLink(event.target.value)}
                  placeholder="tg://proxy?server=...&port=...&secret=..."
                  spellCheck={false}
                />
              </label>
              <button className="pill-btn soft" onClick={importProxyLink}>
                Подставить
              </button>
            </div>

            <div className="settings-actions">
              <button className="pill-btn primary" onClick={saveProxy}>
                Сохранить прокси
              </button>
              {settings.proxy && (
                <button className="pill-btn soft" onClick={disableProxy}>
                  Отключить
                </button>
              )}
            </div>

            <p className="hint">
              MTProxy работает через локальный мост: клиент шифрует трафик обфусцированным ключом и направляет его в прокси.
            </p>
          </div>
        </div>

        <div className="settings-section">
          <h3>О приложении</h3>
          <div className="settings-card">
            <div className="settings-row split">
              <div>
                <b>MacGram</b>
                <small>build: {APP_BUILD}</small>
              </div>
              <button className="pill-btn soft" onClick={() => api.app.openExternal(REPO_URL)}>
                <Icon name="github" size={14} /> GitHub репозиторий
              </button>
            </div>
            <div className="settings-row split">
              <div>
                <b>Обновления</b>
                <small>Проверка релизов на GitHub</small>
              </div>
              <button className="pill-btn soft" onClick={onCheckUpdates}>
                <Icon name="refresh" size={14} /> Проверить
              </button>
            </div>
            <p className="hint">
              Плашка обновления появляется над списком чатов, когда на GitHub выходит новая версия. Кнопка «Обновить»
              скачивает установщик, а если установка не стартует — открывает страницу релиза.
            </p>
          </div>
        </div>

        <div className="settings-section">
          <button className="pill-btn danger wide" onClick={onLogout}>
            <Icon name="logout" size={15} /> Выйти из аккаунта
          </button>
          <p className="settings-footer">build: {APP_BUILD}</p>
        </div>
      </div>
    </section>
  );
}
