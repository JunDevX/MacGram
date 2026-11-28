import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AppInfo, AuthState, ChatItem, MessageItem, Settings as SettingsModel, UpdateInfo } from './types';
import { APP_BUILD } from './constants';
import { api } from './api';
import { applyTheme } from './theme';
import { TitleBar } from './components/TitleBar';
import { Sidebar } from './components/Sidebar';
import { ChatPane } from './components/ChatPane';
import { Login } from './components/Login';
import { Settings } from './components/Settings';
import { ProfilePanel } from './components/ProfilePanel';

function Splash() {
  return (
    <div className="splash">
      <div className="splash-mark">✦</div>
      <p>MacGram</p>
      <span className="spinner" />
    </div>
  );
}

export default function App() {
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [settings, setSettings] = useState<SettingsModel | null>(null);
  const [auth, setAuth] = useState<AuthState>({ status: 'loading' });
  const [chats, setChats] = useState<ChatItem[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [systemDark, setSystemDark] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [network, setNetwork] = useState<'online' | 'syncing' | 'offline'>('online');

  const activeRef = useRef<string | null>(null);
  const loadToken = useRef(0);

  const notify = useCallback((text: string) => setToast(text), []);

  const refreshChats = useCallback(async () => {
    setNetwork((prev) => (prev === 'offline' ? 'syncing' : prev));
    try {
      const list = await api.chats.list();
      setChats(list);
      setNetwork('online');
    } catch (err) {
      setNetwork('offline');
      notify(String(err));
    }
  }, [notify]);

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemDark(media.matches);
    const onMedia = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    media.addEventListener('change', onMedia);

    let disposed = false;
    const unsubs: Array<() => void> = [];

    api.app.info().then(setInfo).catch(() => undefined);
    api.settings.get().then(setSettings).catch((err) => notify(String(err)));
    api.auth
      .state()
      .then((state) => {
        if (!disposed) setAuth(state);
      })
      .catch((err) => {
        if (!disposed) setAuth({ status: 'error', error: String(err) });
      });
    api.update
      .check()
      .then((value) => {
        if (!disposed && value.available) setUpdate(value);
      })
      .catch(() => undefined);

    api.messages
      .onNew((message) => {
        setChats((prev) => {
          const index = prev.findIndex((chat) => chat.id === message.peerId);
          if (index === -1) {
            refreshChats();
            return prev;
          }
          const next = [...prev];
          const chat = next[index];
          next[index] = {
            ...chat,
            preview: message.text || (message.media ? 'Медиа' : ''),
            date: message.date,
            unread: message.out || activeRef.current === message.peerId ? 0 : chat.unread + 1,
          };
          return next;
        });

        if (activeRef.current === message.peerId) {
          setMessages((prev) => (prev.some((item) => item.id === message.id) ? prev : [...prev, message]));
          api.messages.read(message.peerId).catch(() => undefined);
        }
      })
      .then((unlisten) => {
        if (disposed) unlisten();
        else unsubs.push(unlisten);
      })
      .catch(() => undefined);

    api.messages
      .onStatus((status) => {
        if (status === 'offline') setNetwork('offline');
        if (status === 'online') {
          setNetwork((prev) => (prev === 'offline' ? 'syncing' : 'online'));
          refreshChats();
        }
      })
      .then((unlisten) => {
        if (disposed) unlisten();
        else unsubs.push(unlisten);
      })
      .catch(() => undefined);

    api.update
      .onProgress((progress) => setDownloadProgress(progress.percent))
      .then((unlisten) => {
        if (disposed) unlisten();
        else unsubs.push(unlisten);
      })
      .catch(() => undefined);

    return () => {
      disposed = true;
      media.removeEventListener('change', onMedia);
      unsubs.forEach((unlisten) => unlisten());
    };
  }, [notify, refreshChats]);

  useEffect(() => {
    applyTheme(settings, systemDark);
  }, [settings, systemDark]);

  useEffect(() => {
    if (auth.status === 'ready') {
      refreshChats();
    } else {
      setChats([]);
      setMessages([]);
      setActiveId(null);
      activeRef.current = null;
    }
  }, [auth.status, refreshChats]);

  useEffect(() => {
    if (auth.status === 'ready' && auth.error) notify(auth.error);
  }, [auth, notify]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const openChat = async (id: string) => {
    if (activeRef.current === id) {
      setSettingsOpen(false);
      return;
    }
    activeRef.current = id;
    setActiveId(id);
    setSettingsOpen(false);
    setMessages([]);
    setLoadingMessages(true);
    setChats((prev) => prev.map((chat) => (chat.id === id ? { ...chat, unread: 0 } : chat)));

    const token = loadToken.current + 1;
    loadToken.current = token;
    try {
      const items = await api.messages.list(id);
      if (loadToken.current === token) setMessages(items);
    } catch (err) {
      notify(String(err));
    } finally {
      if (loadToken.current === token) setLoadingMessages(false);
    }
    api.messages.read(id).catch(() => undefined);
  };

  const sendMessage = async (text: string) => {
    const peerId = activeRef.current;
    if (!peerId) return;
    try {
      const message = await api.messages.send(peerId, text);
      setMessages((prev) => (prev.some((item) => item.id === message.id) ? prev : [...prev, message]));
      setChats((prev) =>
        prev.map((chat) => (chat.id === peerId ? { ...chat, preview: text, date: message.date, unread: 0 } : chat)),
      );
    } catch (err) {
      notify(String(err) || 'Сообщение не отправлено');
    }
  };

  const saveSettings = async (patch: Partial<SettingsModel>) => {
    if (!settings) return;
    const next = { ...settings, ...patch };
    setSettings(next);
    try {
      const saved = await api.settings.save(next);
      setSettings(saved);
      if ('proxy' in patch || 'apiId' in patch || 'apiHash' in patch) {
        const state = await api.auth.state();
        setAuth(state);
        if (state.status === 'ready') await refreshChats();
      }
    } catch (err) {
      notify(String(err));
    }
  };

  const login = (phone: string, apiId: number, apiHash: string) => {
    setAuth((prev) => ({ ...prev, status: 'loading', error: undefined }));
    api.auth
      .login(phone, apiId, apiHash)
      .then((state) => {
        setAuth(state);
        if (state.status === 'ready') refreshChats();
      })
      .catch((err) => setAuth({ status: 'error', error: String(err) }));
  };

  const submitCode = (code: string) => {
    setAuth((prev) => ({ ...prev, status: 'loading', error: undefined }));
    api.auth
      .code(code)
      .then((state) => {
        setAuth(state);
        if (state.status === 'ready') refreshChats();
      })
      .catch((err) => setAuth({ status: 'error', error: String(err) }));
  };

  const submitPassword = (password: string) => {
    setAuth((prev) => ({ ...prev, status: 'loading', error: undefined }));
    api.auth
      .password(password)
      .then((state) => {
        setAuth(state);
        if (state.status === 'ready') refreshChats();
      })
      .catch((err) => setAuth({ status: 'error', error: String(err) }));
  };

  const logout = async () => {
    if (!window.confirm('Выйти из аккаунта на этом устройстве?')) return;
    try {
      const state = await api.auth.logout();
      setAuth(state);
      setSettingsOpen(false);
      setChats([]);
      setMessages([]);
      setActiveId(null);
      activeRef.current = null;
    } catch (err) {
      notify(String(err));
    }
  };

  const installUpdate = async () => {
    if (downloading) return;
    setDownloading(true);
    setDownloadProgress(0);
    try {
      const result = await api.update.install();
      if (result.status === 'opened') notify('Установщик открыт. Следуйте шагам установки.');
      else if (result.status === 'external') notify('Открыл страницу релиза — скачайте установщик вручную.');
      else notify(result.error || 'Не удалось установить обновление');
    } catch (err) {
      notify(String(err));
    } finally {
      setDownloading(false);
    }
  };

  const checkUpdates = async () => {
    try {
      const value = await api.update.check();
      if (value.available) {
        setUpdate(value);
        setUpdateDismissed(false);
        notify(`Доступно обновление v${value.version}`);
      } else {
        notify('Установлена последняя версия');
      }
    } catch (err) {
      notify(String(err));
    }
  };

  const activeChat = useMemo(() => chats.find((chat) => chat.id === activeId) ?? null, [chats, activeId]);

  if (!settings) return <Splash />;

  return (
    <div className="app">
      <TitleBar
        build={info?.build ?? APP_BUILD}
        onSettings={() => {
          setProfileOpen(false);
          setSettingsOpen((value) => !value);
        }}
        settingsOpen={settingsOpen}
      />

      <main className="app-body">
        {auth.status === 'ready' ? (
          <div className="workspace">
            <Sidebar
              chats={chats}
              activeId={activeId}
              network={network}
              profile={auth.profile}
              update={updateDismissed ? null : update}
              updateProgress={downloadProgress}
              downloading={downloading}
              onSelect={openChat}
              onSettings={() => {
                setProfileOpen(false);
                setSettingsOpen(true);
              }}
              onProfile={() => {
                setSettingsOpen(false);
                setProfileOpen(true);
              }}
              onInstall={installUpdate}
              onDismissUpdate={() => setUpdateDismissed(true)}
            />
            <ChatPane chat={activeChat} messages={messages} loading={loadingMessages} onSend={sendMessage} />
            {profileOpen && !settingsOpen && <ProfilePanel profile={auth.profile} onClose={() => setProfileOpen(false)} />}
          </div>
        ) : auth.status === 'loading' ? (
          <Splash />
        ) : (
          <Login
            state={auth}
            settings={settings}
            onLogin={login}
            onCode={submitCode}
            onPassword={submitPassword}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        )}

        {settingsOpen && (
          <Settings
            settings={settings}
            profile={auth.profile}
            onSave={saveSettings}
            onLogout={logout}
            onClose={() => setSettingsOpen(false)}
            onCheckUpdates={checkUpdates}
            onToast={notify}
          />
        )}

        {toast && (
          <div className="toast" onClick={() => setToast(null)} role="status">
            {toast}
          </div>
        )}
      </main>
    </div>
  );
}
