import { useEffect, useRef, useState } from 'react';
import type { Prefs, Profile, ProxyConfig, Settings as SettingsModel, ThemeMode } from '../types';
import { APP_BUILD, DEV_CHAT_URL, REPO_URL, SITE_URL } from '../constants';
import { api } from '../api';
import { getPrefs, setPrefs } from '../prefs';
import { parseTelegramTheme } from '../theme';
import { toast } from '../toast';
import { Avatar } from './Avatar';
import { Icon } from './Icons';

type Props = {
  settings: SettingsModel;
  prefs: Prefs;
  profile?: Profile;
  online: boolean;
  onSave: (patch: Partial<SettingsModel>) => Promise<void>;
  onLogout: () => void;
  onClose: () => void;
  onCheckUpdates: () => Promise<void>;
  onOpenTheme: () => void;
};

type Page =
  | 'root'
  | 'look'
  | 'account'
  | 'appearance'
  | 'privacy'
  | 'security'
  | 'notifications'
  | 'storage'
  | 'devices'
  | 'language'
  | 'proxy'
  | 'hotkeys'
  | 'about';

const PAGE_DEPTH: Record<Page, number> = {
  root: 0,
  look: 1,
  account: 1,
  appearance: 1,
  privacy: 1,
  security: 1,
  notifications: 1,
  storage: 1,
  devices: 1,
  language: 1,
  proxy: 1,
  hotkeys: 1,
  about: 1,
};

const THEMES: Array<{ id: ThemeMode; label: string; icon: string }> = [
  { id: 'system', label: 'Системная', icon: 'monitor' },
  { id: 'light', label: 'Светлая', icon: 'sun' },
  { id: 'dark', label: 'Тёмная', icon: 'moon' },
];

const CREDENTIALS_HINT =
  'Нужны для нового подключения: my.telegram.org → API development tools → App api_id и api_hash.';

function Toggle({ value, onChange }: { value: boolean; onChange: (value: boolean) => void }) {
  return (
    <button className={`toggle${value ? ' on' : ''}`} onClick={() => onChange(!value)} role="switch" aria-checked={value}>
      <span />
    </button>
  );
}

function BackHeader({ title, onClose, extra }: { title: string; onClose: () => void; extra?: React.ReactNode }) {
  return (
    <header className="settings-header">
      <button className="round-btn ghost" onClick={onClose} aria-label="Назад">
        <Icon name="chevronLeft" size={17} />
      </button>
      <h2>{title}</h2>
      {extra}
    </header>
  );
}

function PageFrame({
  page,
  dir,
  children,
}: {
  page: Page;
  dir: 'forward' | 'back';
  children: React.ReactNode;
}) {
  return (
    <section className="settings-view" key={page} data-dir={dir}>
      {children}
    </section>
  );
}

function Row({
  icon,
  label,
  value,
  onClick,
  danger,
  children,
}: {
  icon?: string;
  label: string;
  value?: React.ReactNode;
  onClick?: () => void;
  danger?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <button className={`settings-row${danger ? ' danger' : ''}${onClick ? '' : ' static'}`} onClick={onClick}>
      {icon && <span className="row-icon"><Icon name={icon} size={17} /></span>}
      <span className="row-label">{label}</span>
      <span className="row-value">{children ?? value}</span>
    </button>
  );
}

export function Settings({
  settings,
  prefs,
  profile,
  online,
  onSave,
  onLogout,
  onClose,
  onCheckUpdates,
  onOpenTheme,
}: Props) {
  const [page, setPage] = useState<Page>('root');
  const [dir, setDir] = useState<'forward' | 'back'>('forward');
  const [apiId, setApiId] = useState(String(settings.apiId));
  const [apiHash, setApiHash] = useState(settings.apiHash);
  const [host, setHost] = useState(settings.proxy?.host ?? '');
  const [port, setPort] = useState(String(settings.proxy?.port ?? 1080));
  const [username, setUsername] = useState(settings.proxy?.username ?? '');
  const [password, setPassword] = useState(settings.proxy?.password ?? '');
  const [kind, setKind] = useState<ProxyConfig['type']>(settings.proxy?.type ?? 'socks5');
  const [secret, setSecret] = useState(settings.proxy?.secret ?? '');
  const [proxyLink, setProxyLink] = useState('');
  const [themeLink, setThemeLink] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const open = () => {
      setDir('forward');
      setPage('proxy');
    };
    window.addEventListener('macgram:open-proxy', open);
    return () => window.removeEventListener('macgram:open-proxy', open);
  }, []);

  const go = (next: Page) => {
    setDir(PAGE_DEPTH[next] >= PAGE_DEPTH[page] && next !== 'root' ? 'forward' : 'back');
    setPage(next);
    if (next === 'root') setThemeLink('');
  };

  const saveCredentials = async () => {
    const id = Number(apiId);
    if (!Number.isFinite(id) || id <= 0 || apiHash.trim().length < 16) {
      toast('Проверьте api_id и api_hash', 'error', 'Параметры API');
      return;
    }
    await onSave({ apiId: id, apiHash: apiHash.trim() });
    toast('Параметры API сохранены', 'success');
  };

  const importProxyLink = () => {
    const value = proxyLink.trim();
    if (!value.startsWith('tg://proxy?') && !value.startsWith('https://t.me/proxy?')) {
      toast('Ссылка должна начинаться с tg://proxy? или https://t.me/proxy?', 'error', 'Прокси');
      return;
    }
    const raw = value.replace(/^https:\/\/t\.me\//, 'tg://');
    const params = new URLSearchParams(raw.slice('tg://proxy?'.length));
    const server = params.get('server')?.trim() ?? '';
    const portValue = Number(params.get('port') ?? '');
    const secretValue = (params.get('secret') ?? '').trim();
    if (!server || !Number.isFinite(portValue) || portValue < 1 || portValue > 65535 || !secretValue) {
      toast('В ссылке нет server, port или secret', 'error', 'Прокси');
      return;
    }
    setKind('mtproxy');
    setHost(server);
    setPort(String(portValue));
    setSecret(secretValue.replace(/^(dd|ee)/i, ''));
    toast('Данные прокси подставлены — нажмите «Сохранить»', 'info');
  };

  const saveProxy = async () => {
    const portNumber = Number(port);
    if (!host.trim() || !Number.isFinite(portNumber) || portNumber < 1 || portNumber > 65535) {
      toast('Проверьте адрес и порт прокси', 'error', 'Прокси');
      return;
    }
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

  const applyThemeText = async (text: string) => {
    const parsed = parseTelegramTheme(text);
    if (!parsed) {
      toast('Не удалось распознать тему. Проверьте файл или ссылку.', 'error', 'Тема');
      return;
    }
    await onSave({ telegramTheme: parsed });
    setThemeLink('');
    toast(`Тема «${parsed.name}» применена`, 'success');
  };

  if (page === 'appearance') {
    return (
      <PageFrame page={page} dir={dir}>
        <BackHeader title="Оформление" onClose={() => go('root')} />
        <div className="settings-scroll">
          <div className="settings-section">
            <h3>Тема</h3>
            <div className="settings-card">
              <div className="theme-grid">
                {THEMES.map((theme) => (
                  <button
                    key={theme.id}
                    className={`theme-tile${settings.themeMode === theme.id ? ' active' : ''}`}
                    onClick={() => onSave({ themeMode: theme.id })}
                  >
                    <span className={`theme-preview ${theme.id}`}>
                      <span className="tp-side" />
                      <span className="tp-main">
                        <i />
                        <i />
                      </span>
                    </span>
                    <span className="theme-label">
                      <Icon name={theme.icon} size={14} /> {theme.label}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="settings-section">
            <h3>Цвет акцента</h3>
            <div className="settings-card accent-card">
              {ACCENT_LIST.map((item) => (
                <button
                  key={item.id}
                  className={`accent-tile${prefs.accent === item.id ? ' active' : ''}`}
                  onClick={() => setPrefs({ accent: item.id })}
                >
                  <span className="accent-tile-dot" style={{ background: item.swatch }} />
                  <span className="accent-tile-label">{item.label}</span>
                  {prefs.accent === item.id && <Icon name="check" size={14} />}
                </button>
              ))}
            </div>
          </div>

          <div className="settings-section">
            <h3>Чаты</h3>
            <div className="settings-card">
              <Row icon="user" label="Форма аватаров">
                <div className="segmented small">
                  <button className={prefs.avatarShape === 'round' ? 'active' : ''} onClick={() => setPrefs({ avatarShape: 'round' })}>
                    <span className="shape-demo round" /> Круглые
                  </button>
                  <button
                    className={prefs.avatarShape === 'squircle' ? 'active' : ''}
                    onClick={() => setPrefs({ avatarShape: 'squircle' })}
                  >
                    <span className="shape-demo squircle" /> Скруглённые
                  </button>
                </div>
              </Row>
              <Row icon="chat" label="Размер шрифта сообщений">
                <div className="segmented small">
                  {[0.9, 1, 1.1, 1.2].map((scale) => (
                    <button
                      key={scale}
                      className={Math.abs(prefs.messageScale - scale) < 0.01 ? 'active' : ''}
                      onClick={() => setPrefs({ messageScale: scale })}
                    >
                      {['A', 'A', 'A', 'A'][Math.round((scale - 0.9) * 10)]}
                    </button>
                  ))}
                </div>
              </Row>
              <Row icon="emoji" label="Большие эмодзи в сообщениях">
                <Toggle value={prefs.largeEmoji} onChange={(value) => setPrefs({ largeEmoji: value })} />
              </Row>
              <Row icon="sticker" label="Анимированные стикеры">
                <Toggle value={prefs.animatedStickers} onChange={(value) => setPrefs({ animatedStickers: value })} />
              </Row>
              <Row icon="layers" label="Форма иконок">
                <div className="segmented small">
                  <button
                    className={prefs.iconShape === 'round' ? 'active' : ''}
                    onClick={() => setPrefs({ iconShape: 'round' })}
                  >
                    Круглые
                  </button>
                  <button
                    className={prefs.iconShape === 'squircle' ? 'active' : ''}
                    onClick={() => setPrefs({ iconShape: 'squircle' })}
                  >
                    Квадратные
                  </button>
                </div>
              </Row>
              <Row icon="sparkles" label="Liquid Glass">
                <Toggle value={prefs.liquidGlass} onChange={(value) => setPrefs({ liquidGlass: value })} />
              </Row>
            </div>
          </div>

          <div className="settings-section">
            <h3>Истории</h3>
            <div className="settings-card">
              <Row icon="image" label="Показывать истории">
                <Toggle value={prefs.showStories} onChange={(value) => setPrefs({ showStories: value })} />
              </Row>
              <p className="hint">
                Если выключить, кольца историй исчезнут у профилей и в шапке чата. Просмотр историй доступен только в
                официальном клиенте Telegram.
              </p>
            </div>
          </div>

          <div className="settings-section">
            <h3>Тема Telegram</h3>
            <div className="settings-card">
              <Row
                icon="palette"
                label="Тема из Telegram"
                value={settings.telegramTheme ? settings.telegramTheme.name : 'не выбрана'}
                onClick={settings.telegramTheme ? () => void onSave({ telegramTheme: null }) : undefined}
              />
              <div className="settings-actions">
                <button className="pill-btn primary" onClick={onOpenTheme}>
                  <Icon name="palette" size={14} /> Открыть конструктор
                </button>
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
                  <Icon name="file" size={14} /> Импорт файла
                </button>
              </div>
              <div className="theme-link">
                <input
                  value={themeLink}
                  onChange={(event) => setThemeLink(event.target.value)}
                  placeholder="tg://theme/… или base64"
                  spellCheck={false}
                />
                <button className="round-btn ghost" onClick={() => applyThemeText(themeLink)} aria-label="Применить тему">
                  <Icon name="check" size={15} />
                </button>
              </div>
            </div>
          </div>
        </div>
      </PageFrame>
    );
  }

  if (page === 'look') {
    return (
      <PageFrame page={page} dir={dir}>
        <BackHeader title="Внешний вид MacGram" onClose={() => go('root')} />
        <div className="settings-scroll">
          <div className="settings-section">
            <h3>Аватарки</h3>
            <div className="settings-card">
              <Row icon="user" label="Форма">
                <div className="segmented small">
                  <button
                    className={prefs.avatarShape === 'round' ? 'active' : ''}
                    onClick={() => setPrefs({ avatarShape: 'round', avatarRadius: 50 })}
                  >
                    Круглые
                  </button>
                  <button
                    className={prefs.avatarShape === 'squircle' ? 'active' : ''}
                    onClick={() => setPrefs({ avatarShape: 'squircle' })}
                  >
                    Квадратные
                  </button>
                </div>
              </Row>
              <Row icon="drag" label="Скругление">
                <div className="radius-control">
                  <input
                    type="range"
                    min={0}
                    max={50}
                    value={prefs.avatarRadius}
                    onChange={(event) =>
                      setPrefs({ avatarShape: 'squircle', avatarRadius: Number(event.target.value) })
                    }
                  />
                  <span>{prefs.avatarRadius}%</span>
                </div>
              </Row>
              <div className="look-preview">
                <div>
                  <Avatar peerId={profile?.id ?? 'me'} title={profile?.name ?? 'Вы'} size={58} />
                  <small>вы</small>
                </div>
                <div>
                  <Avatar peerId="macgram-team" title="MacGram" size={46} />
                  <small>контакт</small>
                </div>
                <div>
                  <Avatar peerId="macgram-channel" title="Канал" size={34} />
                  <small>канал</small>
                </div>
              </div>
            </div>
          </div>

          <div className="settings-section">
            <h3>Тема</h3>
            <div className="settings-card">
              <div className="theme-grid">
                {THEMES.map((theme) => (
                  <button
                    key={theme.id}
                    className={`theme-tile${settings.themeMode === theme.id ? ' active' : ''}`}
                    onClick={() => onSave({ themeMode: theme.id })}
                  >
                    <span className={`theme-preview ${theme.id}`}>
                      <span className="tp-side" />
                      <span className="tp-main">
                        <i />
                        <i />
                      </span>
                    </span>
                    <span className="theme-label">
                      <Icon name={theme.icon} size={14} /> {theme.label}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="settings-section">
            <h3>Цвет акцента</h3>
            <div className="settings-card accent-card">
              {ACCENT_LIST.map((item) => (
                <button
                  key={item.id}
                  className={`accent-tile${prefs.accent === item.id ? ' active' : ''}`}
                  onClick={() => setPrefs({ accent: item.id })}
                >
                  <span className="accent-tile-dot" style={{ background: item.swatch }} />
                  <span className="accent-tile-label">{item.label}</span>
                  {prefs.accent === item.id && <Icon name="check" size={14} />}
                </button>
              ))}
            </div>
          </div>

          <div className="settings-section">
            <h3>Иконки и стекло</h3>
            <div className="settings-card">
              <Row icon="layers" label="Форма иконок">
                <div className="segmented small">
                  <button
                    className={prefs.iconShape === 'round' ? 'active' : ''}
                    onClick={() => setPrefs({ iconShape: 'round' })}
                  >
                    Круглые
                  </button>
                  <button
                    className={prefs.iconShape === 'squircle' ? 'active' : ''}
                    onClick={() => setPrefs({ iconShape: 'squircle' })}
                  >
                    Квадратные
                  </button>
                </div>
              </Row>
              <Row icon="sparkles" label="Liquid Glass">
                <Toggle value={prefs.liquidGlass} onChange={(value) => setPrefs({ liquidGlass: value })} />
              </Row>
              <p className="hint">
                Liquid Glass добавляет полупрозрачные панели с размытием и мягкими бликами. Отключите, если нужен
                максимально простой и быстрый интерфейс.
              </p>
            </div>
          </div>

          <div className="settings-actions">
            <button className="pill-btn primary" onClick={onOpenTheme}>
              <Icon name="palette" size={14} /> Конструктор тем
            </button>
            <button
              className="pill-btn soft"
              onClick={() => setPrefs({ avatarShape: 'round', avatarRadius: 50, accent: 'green' })}
            >
              Сбросить оформление
            </button>
          </div>
        </div>
      </PageFrame>
    );
  }

  if (page === 'account') {
    return (
      <PageFrame page={page} dir={dir}>
        <BackHeader title="Аккаунт" onClose={() => go('root')} />
        <div className="settings-scroll">
          {profile && (
            <div className="settings-card profile-card">
              <Avatar peerId={profile.id} title={profile.name} size={56} premium={profile.premium} online={online} />
              <div className="profile-info">
                <b>{profile.name}</b>
                <small>{profile.username ? `@${profile.username}` : profile.phone ?? 'Telegram'}</small>
              </div>
              <span className={`premium-status${profile.premium ? ' active' : ''}`}>
                <Icon name="crown" size={13} /> {profile.premium ? 'Premium' : 'Free'}
              </span>
            </div>
          )}
          <div className="settings-card">
            <Row icon="at" label="ID" value={profile?.id ?? '—'} />
            <Row icon="phone" label="Телефон" value={profile?.phone ?? '—'} />
            <Row icon="user" label="Имя пользователя" value={profile?.username ? `@${profile.username}` : 'нет'} />
            <Row
              icon="edit"
              label="Изменить имя и фото"
              onClick={() => toast('Изменение профиля — только в официальном клиенте Telegram.', 'info')}
            />
          </div>
          <div className="settings-card">
            <Row icon="key" label="api_id" value={settings.apiId} />
            <Row icon="key" label="api_hash" value={`${settings.apiHash.slice(0, 8)}…`} />
            <div className="field-pad">
              <label className="field">
                <span>api_id</span>
                <input value={apiId} onChange={(event) => setApiId(event.target.value.replace(/\D/g, ''))} spellCheck={false} />
              </label>
              <label className="field">
                <span>api_hash</span>
                <input value={apiHash} onChange={(event) => setApiHash(event.target.value)} spellCheck={false} />
              </label>
              <button className="pill-btn primary" onClick={saveCredentials}>
                Сохранить
              </button>
              <p className="hint">{CREDENTIALS_HINT}</p>
            </div>
          </div>
        </div>
      </PageFrame>
    );
  }

  if (page === 'privacy') {
    return (
      <PageFrame page={page} dir={dir}>
        <BackHeader title="Конфиденциальность" onClose={() => go('root')} />
        <div className="settings-scroll">
          <div className="settings-card">
            <Row icon="check" label="Отчёты о прочтении">
              <Toggle value={prefs.readReceipts} onChange={(value) => setPrefs({ readReceipts: value })} />
            </Row>
            <Row icon="eye" label="Показывать «в сети»">
              <Toggle value={prefs.onlineVisible} onChange={(value) => setPrefs({ onlineVisible: value })} />
            </Row>
            <Row icon="bellOff" label="Скрывать прочитанные без звука в непрочитанных">
              <Toggle value={prefs.hideMutedInUnread} onChange={(value) => setPrefs({ hideMutedInUnread: value })} />
            </Row>
          </div>
          <div className="settings-card">
            <Row
              icon="ban"
              label="Заблокированные пользователи"
              value="0"
              onClick={() => toast('Список блокировок доступен в официальном клиенте.', 'info')}
            />
            <Row
              icon="user"
              label="Личные сообщения"
              value="Все"
              onClick={() => toast('Точные правила приватности настраиваются в официальном клиенте.', 'info')}
            />
            <Row
              icon="phone"
              label="Звонки"
              value="Контакты"
              onClick={() => toast('Настройка звонков — только в официальном клиенте.', 'info')}
            />
          </div>
          <p className="hint">
            Переключатели выше сохраняются локально в MacGram. Полные правила «Кто видит…» находятся на сервере Telegram
            и меняются в официальном приложении.
          </p>
        </div>
      </PageFrame>
    );
  }

  if (page === 'security') {
    return (
      <PageFrame page={page} dir={dir}>
        <BackHeader title="Безопасность" onClose={() => go('root')} />
        <div className="settings-scroll">
          <div className="settings-card">
            <Row icon="database" label="Пароль для входа" value="недоступно" />
            <Row
              icon="monitor"
              label="Активные сеансы"
              value="официальный клиент"
              onClick={() => toast('Список сеансов и выход — в официальном клиенте Telegram.', 'info')}
            />
            <Row
              icon="shield"
              label="Шифрование"
              value="MTProto"
              onClick={() => toast('Трафик шифруется протоколом MTProto 2.0.', 'info')}
            />
            <Row
              icon="key"
              label="Облачный пароль (2FA)"
              value="только в Telegram"
              onClick={() => toast('Включение и смена облачного пароля — только в официальном клиенте.', 'info')}
            />
          </div>
          <div className="settings-card">
            <Row icon="lock" label="Секретные чаты" value="только в Telegram" />
            <p className="hint">
              Секретные чаты используют сквозное шифрование и привязаны к устройству. В MacGram они не поддерживаются:
              используйте официальный клиент.
            </p>
          </div>
        </div>
      </PageFrame>
    );
  }

  if (page === 'notifications') {
    return (
      <PageFrame page={page} dir={dir}>
        <BackHeader title="Уведомления" onClose={() => go('root')} />
        <div className="settings-scroll">
          <div className="settings-card">
            <Row icon="bell" label="Уведомления">
              <Toggle value={prefs.notifications} onChange={(value) => setPrefs({ notifications: value })} />
            </Row>
            <Row icon="volume" label="Звук">
              <Toggle value={prefs.sounds} onChange={(value) => setPrefs({ sounds: value })} />
            </Row>
            <Row icon="eye" label="Предпросмотр текста">
              <Toggle value={prefs.previews} onChange={(value) => setPrefs({ previews: value })} />
            </Row>
            <Row icon="clock" label="Тихие часы (23:00–08:00)">
              <Toggle value={prefs.quietHours} onChange={(value) => setPrefs({ quietHours: value })} />
            </Row>
          </div>
          <p className="hint">
            MacGram показывает системные уведомления, когда окно не в фокусе. Звук уведомлений выбирается в настройках
            операционной системы.
          </p>
        </div>
      </PageFrame>
    );
  }

  if (page === 'storage') {
    return (
      <PageFrame page={page} dir={dir}>
        <BackHeader title="Данные и память" onClose={() => go('root')} />
        <div className="settings-scroll">
          <div className="settings-card">
            <Row icon="image" label="Автозагрузка фото">
              <Toggle value={prefs.autoDownloadPhotos} onChange={(value) => setPrefs({ autoDownloadPhotos: value })} />
            </Row>
            <Row icon="edit" label="Сохранять черновики">
              <Toggle value={prefs.saveDrafts} onChange={(value) => setPrefs({ saveDrafts: value })} />
            </Row>
            <Row
              icon="broom"
              label="Очистить кэш черновиков"
              onClick={() => {
                Object.keys(localStorage)
                  .filter((key) => key.startsWith('macgram.draft.'))
                  .forEach((key) => localStorage.removeItem(key));
                toast('Черновики удалены', 'success');
              }}
            />
            <Row
              icon="database"
              label="Статистика zapi"
              onClick={() => {
                localStorage.removeItem('macgram.zapi.v1');
                toast('Статистика zapi сброшена', 'success');
              }}
            />
          </div>
          <p className="hint">
            Медиа хранится в папке приложения на этом компьютере. Управление кэшем медиа — в разделе «Продвинутые».
          </p>
        </div>
      </PageFrame>
    );
  }

  if (page === 'devices') {
    return (
      <PageFrame page={page} dir={dir}>
        <BackHeader title="Устройства" onClose={() => go('root')} />
        <div className="settings-scroll">
          <div className="settings-card">
            <Row icon="monitor" label="Этот компьютер" value={<span className="status-chip on">активно</span>} />
            <Row icon="database" label="Хранилище сессии" value="локально" />
            <Row icon="lock" label="Протокол" value="MTProto 2.0" />
          </div>
          <p className="hint">
            Подключение MacGram выглядит в Telegram как «MacGram Desktop». Завершить другие сеансы можно из официального
            клиента.
          </p>
        </div>
      </PageFrame>
    );
  }

  if (page === 'language') {
    return (
      <PageFrame page={page} dir={dir}>
        <BackHeader title="Язык" onClose={() => go('root')} />
        <div className="settings-scroll">
          <div className="settings-card">
            <Row icon="globe" label="Язык интерфейса" value="Русский" />
            <Row icon="translate" label="Переводить сообщения" value="только в Telegram" />
          </div>
          <p className="hint">
            Автоперевод каналов и сообщений работает на серверах Telegram и доступен в официальном клиенте.
          </p>
        </div>
      </PageFrame>
    );
  }

  if (page === 'proxy') {
    return (
      <PageFrame page={page} dir={dir}>
        <BackHeader title="Прокси" onClose={() => go('root')} />
        <div className="settings-scroll">
          <div className="settings-section">
            <h3>Сеть</h3>
            <div className="settings-card">
              <div className="field-pad">
                <label className="field">
                  <span>Тип прокси</span>
                  <select value={kind} onChange={(event) => setKind(event.target.value as ProxyConfig['type'])}>
                    <option value="socks5">SOCKS5</option>
                    <option value="mtproxy">MTProxy</option>
                  </select>
                </label>
                <div className="field-row">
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
                <div className="field-row">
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
                <label className="field">
                  <span>Ссылка на прокси</span>
                  <input
                    value={proxyLink}
                    onChange={(event) => setProxyLink(event.target.value)}
                    placeholder="tg://proxy?server=…&port=…&secret=…"
                    spellCheck={false}
                  />
                </label>
                <div className="settings-actions">
                  <button className="pill-btn soft" onClick={importProxyLink}>
                    Подставить
                  </button>
                  <button className="pill-btn primary" onClick={saveProxy}>
                    Сохранить прокси
                  </button>
                  {settings.proxy && (
                    <button className="pill-btn soft danger" onClick={disableProxy}>
                      Отключить
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </PageFrame>
    );
  }

  if (page === 'hotkeys') {
    return (
      <PageFrame page={page} dir={dir}>
        <BackHeader title="Горячие клавиши" onClose={() => go('root')} />
        <div className="settings-scroll">
          <div className="settings-card">
            {HOTKEYS.map((item) => (
              <Row key={item.label} icon="key" label={item.label}>
                <span className="hotkey-keys">
                  {item.keys.map((key) => (
                    <kbd key={key}>{key}</kbd>
                  ))}
                </span>
              </Row>
            ))}
          </div>
          <p className="hint">
            На macOS используйте ⌘ вместо Ctrl. Комбинации работают, пока окно MacGram в фокусе.
          </p>
        </div>
      </PageFrame>
    );
  }

  if (page === 'about') {
    return (
      <PageFrame page={page} dir={dir}>
        <BackHeader title="О приложении" onClose={() => go('root')} />
        <div className="settings-scroll">
          <div className="about-hero">
            <div className="app-logo">
              <Icon name="send" size={30} filled />
            </div>
            <h2>MacGram</h2>
            <p>build {APP_BUILD}</p>
          </div>
          <div className="settings-card">
            <Row icon="refresh" label="Проверить обновления" onClick={() => void onCheckUpdates()} />
            <Row icon="github" label="GitHub репозиторий" onClick={() => api.app.openExternal(REPO_URL)} />
            <Row icon="shield" label="Лицензия" value="MIT" />
          </div>
        </div>
      </PageFrame>
    );
  }

  return (
    <PageFrame page={page} dir={dir}>
      <BackHeader title="Настройки" onClose={onClose} />
      <div className="settings-scroll">
        <div className="settings-card list">
          <Row
            icon="palette"
            label="Внешний вид MacGram"
            value="аватарки и темы"
            onClick={() => go('look')}
          />
        </div>

        {profile && (
          <button className="settings-profile" onClick={() => go('account')}>
            <Avatar peerId={profile.id} title={profile.name} size={54} premium={profile.premium} online={online} />
            <span className="settings-profile-text">
              <b>{profile.name}</b>
              <small>{profile.username ? `@${profile.username}` : profile.phone ?? 'Telegram'}</small>
            </span>
            <Icon name="chevronRight" size={15} />
          </button>
        )}

        <div className="settings-card list">
          <Row icon="user" label="Аккаунт" value={profile?.phone} onClick={() => go('account')} />
          <Row icon="shield" label="Конфиденциальность" onClick={() => go('privacy')} />
          <Row icon="bell" label="Уведомления" onClick={() => go('notifications')} />
          <Row icon="database" label="Данные и память" onClick={() => go('storage')} />
          <Row icon="monitor" label="Устройства" value={online ? 'в сети' : 'не в сети'} onClick={() => go('devices')} />
        </div>

        <div className="settings-card list">
          <Row icon="palette" label="Оформление" value={THEMES.find((theme) => theme.id === settings.themeMode)?.label} onClick={() => go('appearance')} />
          <Row icon="layers" label="Сменить тему" onClick={onOpenTheme} />
          <Row icon="globe" label="Язык" value="Русский" onClick={() => go('language')} />
        </div>

        <div className="settings-card list">
          <Row icon="lock" label="Безопасность" onClick={() => go('security')} />
          <Row
            icon="globe"
            label="Прокси"
            value={settings.proxy ? `${settings.proxy.type === 'mtproxy' ? 'MTProxy' : 'SOCKS5'} · ${settings.proxy.host}` : 'выключен'}
            onClick={() => go('proxy')}
          />
          <Row icon="key" label="Горячие клавиши" onClick={() => go('hotkeys')} />
          <Row icon="info" label="О MacGram" value={APP_BUILD} onClick={() => go('about')} />
        </div>

        <button
          className="settings-logout"
          onClick={() => {
            if (window.confirm('Выйти из аккаунта на этом устройстве?')) onLogout();
          }}
        >
          <Icon name="logout" size={16} /> Выйти из аккаунта
        </button>

        <p className="settings-footer">
          Telegram-клиент в эстетике macOS · {getPrefs().accent ? '' : ''}build {APP_BUILD}
        </p>

        <div className="settings-links">
          <button className="settings-link" onClick={() => api.app.openExternal(DEV_CHAT_URL)}>
            <span className="link-icon">
              <Icon name="send" size={15} />
            </span>
            <span className="link-text">
              <b>Telegram разработчиков</b>
              <small>@zapl_programing</small>
            </span>
            <Icon name="share" size={14} className="link-external" />
          </button>
          <button className="settings-link" onClick={() => api.app.openExternal(REPO_URL)}>
            <span className="link-icon">
              <Icon name="github" size={15} />
            </span>
            <span className="link-text">
              <b>GitHub репозиторий</b>
              <small>JunDevX/MacGram</small>
            </span>
            <Icon name="share" size={14} className="link-external" />
          </button>
          <button className="settings-link" onClick={() => api.app.openExternal(SITE_URL)}>
            <span className="link-icon">
              <Icon name="globe" size={15} />
            </span>
            <span className="link-text">
              <b>Официальный сайт</b>
              <small>macgram.zaplcorp.ru</small>
            </span>
            <Icon name="share" size={14} className="link-external" />
          </button>
        </div>
      </div>
    </PageFrame>
  );
}

const HOTKEYS: Array<{ label: string; keys: string[] }> = [
  { label: 'Настройки', keys: ['⌘', ','] },
  { label: 'Поиск по чатам', keys: ['⌘', 'K'] },
  { label: 'Поиск в открытом чате', keys: ['⌘', 'F'] },
  { label: 'Чаты / Профиль / Настройки', keys: ['⌘', '1–3'] },
  { label: 'Свернуть окно', keys: ['⌘', 'M'] },
  { label: 'Закрыть окно или меню', keys: ['Esc'] },
  { label: 'Предыдущий / следующий чат', keys: ['⌥', '↑↓'] },
];

const ACCENT_LIST = [
  { id: 'green' as const, label: 'Зелёная', swatch: '#4fae4e' },
  { id: 'blue' as const, label: 'Синяя', swatch: '#3390ec' },
  { id: 'violet' as const, label: 'Фиолетовая', swatch: '#8b5cf6' },
  { id: 'pink' as const, label: 'Розовая', swatch: '#ec4899' },
  { id: 'red' as const, label: 'Красная', swatch: '#ef4444' },
  { id: 'orange' as const, label: 'Оранжевая', swatch: '#f97316' },
  { id: 'teal' as const, label: 'Бирюзовая', swatch: '#14b8a6' },
  { id: 'mono' as const, label: 'Белая', swatch: '#d9dde3' },
];
