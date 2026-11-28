import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AppInfo,
  AuthState,
  ChatItem,
  FolderItem,
  MessageItem,
  Section,
  Settings as SettingsModel,
  UpdateInfo,
} from './types';
import { APP_BUILD } from './constants';
import { api } from './api';
import { applyTheme } from './theme';
import { TitleBar } from './components/TitleBar';
import { Sidebar } from './components/Sidebar';
import { BottomNav } from './components/BottomNav';
import { ChatPane } from './components/ChatPane';
import { Login } from './components/Login';
import { Settings } from './components/Settings';
import { ProfilePanel } from './components/ProfilePanel';

const PAGE_SIZE = 40;

type ChatCache = {
  items: MessageItem[];
  complete: boolean;
};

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
  const [folders, setFolders] = useState<FolderItem[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [systemDark, setSystemDark] = useState(false);
  const [section, setSection] = useState<Section>('chats');
  const [overlaySettings, setOverlaySettings] = useState(false);
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [network, setNetwork] = useState<'online' | 'syncing' | 'offline'>('online');

  const activeRef = useRef<string | null>(null);
  const loadToken = useRef(0);
  const cache = useRef(new Map<string, ChatCache>());
  const messagesRef = useRef<MessageItem[]>([]);
  const loadingMoreRef = useRef(false);

  const notify = useCallback((text: string) => setToast(text), []);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const writeCache = useCallback((peerId: string, items: MessageItem[], complete: boolean) => {
    cache.current.set(peerId, { items, complete });
  }, []);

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

  const refreshFolders = useCallback(async () => {
    try {
      setFolders(await api.chats.folders());
    } catch {
      setFolders([]);
    }
  }, []);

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
        const isActive = activeRef.current === message.peerId;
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
            unread: message.out || isActive ? 0 : chat.unread + 1,
          };
          return next;
        });

        if (isActive) {
          setMessages((prev) => {
            if (prev.some((item) => item.id === message.id)) return prev;
            const next = [...prev, message];
            writeCache(message.peerId, next, false);
            return next;
          });
          api.messages.read(message.peerId).catch(() => undefined);
        } else {
          cache.current.delete(message.peerId);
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

    api.messages
      .onRead((receipt) => {
        setChats((prev) =>
          prev.map((chat) =>
            chat.id === receipt.peerId
              ? { ...chat, readOutbox: Math.max(chat.readOutbox, receipt.maxId) }
              : chat,
          ),
        );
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
  }, [notify, refreshChats, writeCache]);

  useEffect(() => {
    applyTheme(settings, systemDark);
  }, [settings, systemDark]);

  useEffect(() => {
    if (auth.status === 'ready') {
      refreshChats();
      refreshFolders();
    } else {
      setChats([]);
      setFolders([]);
      setMessages([]);
      setActiveId(null);
      setSection('chats');
      cache.current.clear();
      activeRef.current = null;
    }
  }, [auth.status, refreshChats, refreshFolders]);

  useEffect(() => {
    if (auth.status === 'ready' && auth.error) notify(auth.error);
  }, [auth, notify]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const openChat = async (id: string) => {
    setSection('chats');
    if (activeRef.current === id) return;
    activeRef.current = id;
    setActiveId(id);
    setChats((prev) => prev.map((chat) => (chat.id === id ? { ...chat, unread: 0 } : chat)));

    const token = loadToken.current + 1;
    loadToken.current = token;

    const cached = cache.current.get(id);
    if (cached) {
      setMessages(cached.items);
      setLoadingMessages(false);
      setHasMore(!cached.complete);
      api.messages.read(id).catch(() => undefined);
      return;
    }

    setMessages([]);
    setHasMore(false);
    setLoadingMessages(true);
    try {
      const items = await api.messages.list(id);
      if (loadToken.current !== token) return;
      setMessages(items);
      setHasMore(items.length >= PAGE_SIZE);
      writeCache(id, items, items.length < PAGE_SIZE);
    } catch (err) {
      notify(String(err));
    } finally {
      if (loadToken.current === token) setLoadingMessages(false);
    }
    api.messages.read(id).catch(() => undefined);
  };

  const loadMore = async () => {
    const peerId = activeRef.current;
    if (!peerId || loadingMoreRef.current) return;
    const current = messagesRef.current;
    const oldest = current[0]?.id;
    if (!oldest) return;

    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const page = await api.messages.list(peerId, oldest);
      if (activeRef.current !== peerId) return;
      const known = new Set(current.map((item) => item.id));
      const fresh = page.filter((item) => !known.has(item.id));
      const next = [...fresh, ...current];
      setMessages(next);
      const complete = page.length < PAGE_SIZE;
      setHasMore(!complete);
      writeCache(peerId, next, complete);
    } catch (err) {
      notify(String(err));
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  };

  const sendMessage = async (text: string) => {
    const peerId = activeRef.current;
    if (!peerId) return;
    try {
      const message = await api.messages.send(peerId, text);
      setMessages((prev) => {
        if (prev.some((item) => item.id === message.id)) return prev;
        const next = [...prev, message];
        writeCache(peerId, next, false);
        return next;
      });
      setChats((prev) =>
        prev.map((chat) => (chat.id === peerId ? { ...chat, preview: text, date: message.date, unread: 0 } : chat)),
      );
    } catch (err) {
      notify(String(err) || 'Сообщение не отправлено');
    }
  };

  const sendFile = async (path: string) => {
    const peerId = activeRef.current;
    if (!peerId) return;
    notify('Отправляем файл…');
    try {
      const message = await api.messages.sendMedia(peerId, path);
      setMessages((prev) => {
        if (prev.some((item) => item.id === message.id)) return prev;
        const next = [...prev, message];
        writeCache(peerId, next, false);
        return next;
      });
      const preview =
        message.media?.kind === 'photo' ? 'Фото' : message.media?.name || 'Файл';
      setChats((prev) =>
        prev.map((chat) => (chat.id === peerId ? { ...chat, preview, date: message.date, unread: 0 } : chat)),
      );
      notify('Файл отправлен');
    } catch (err) {
      notify(String(err) || 'Файл не отправлен');
    }
  };

  const pressBotButton = async (message: MessageItem, data: string) => {
    const peerId = activeRef.current;
    if (!peerId) return;
    try {
      const answer = await api.messages.callback(peerId, message.id, data);
      if (answer) notify(answer);
    } catch (err) {
      notify(String(err));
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
        if (state.status === 'ready') {
          await refreshChats();
          await refreshFolders();
        }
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
      setSection('chats');
      setChats([]);
      setMessages([]);
      setActiveId(null);
      cache.current.clear();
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
  const totalUnread = useMemo(() => chats.reduce((sum, chat) => sum + chat.unread, 0), [chats]);

  if (!settings) return <Splash />;

  const toggleSettings = () => {
    if (auth.status === 'ready') setSection((prev) => (prev === 'settings' ? 'chats' : 'settings'));
    else setOverlaySettings((value) => !value);
  };

  return (
    <div className="app">
      <TitleBar
        build={info?.build ?? APP_BUILD}
        onSettings={toggleSettings}
        settingsOpen={section === 'settings' || overlaySettings}
      />

      <main className="app-body">
        {auth.status === 'ready' ? (
          <div className="workspace">
            <aside className="sidebar">
              <div className="sidebar-body" key={section}>
                {section === 'chats' && (
                  <Sidebar
                    chats={chats}
                    folders={folders}
                    activeId={activeId}
                    network={network}
                    update={updateDismissed ? null : update}
                    updateProgress={downloadProgress}
                    downloading={downloading}
                    onSelect={openChat}
                    onInstall={installUpdate}
                    onDismissUpdate={() => setUpdateDismissed(true)}
                  />
                )}
                {section === 'settings' && (
                  <Settings
                    settings={settings}
                    profile={auth.profile}
                    onSave={saveSettings}
                    onLogout={logout}
                    onClose={() => setSection('chats')}
                    onCheckUpdates={checkUpdates}
                    onToast={notify}
                  />
                )}
                {section === 'profile' && (
                  <ProfilePanel
                    profile={auth.profile}
                    onOpenSettings={() => setSection('settings')}
                    onLogout={logout}
                  />
                )}
              </div>
              <BottomNav section={section} onSelect={setSection} unread={totalUnread} profile={auth.profile} />
            </aside>

            <ChatPane
              chat={activeChat}
              messages={messages}
              loading={loadingMessages}
              loadingMore={loadingMore}
              hasMore={hasMore}
              onSend={sendMessage}
              onSendFile={sendFile}
              onLoadMore={loadMore}
              onBotButton={pressBotButton}
              onToast={notify}
            />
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
            onOpenSettings={() => setOverlaySettings(true)}
          />
        )}

        {overlaySettings && auth.status !== 'ready' && (
          <div className="settings-overlay" onClick={() => setOverlaySettings(false)}>
            <div className="settings-overlay-panel" onClick={(event) => event.stopPropagation()}>
              <Settings
                settings={settings}
                profile={auth.profile}
                onSave={saveSettings}
                onLogout={logout}
                onClose={() => setOverlaySettings(false)}
                onCheckUpdates={checkUpdates}
                onToast={notify}
              />
            </div>
          </div>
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
