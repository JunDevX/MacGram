import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AuthState,
  ChatItem,
  FolderItem,
  MessageItem,
  PeerInfo,
  Profile,
  ProxyConfig,
  Section,
  Settings as SettingsModel,
  StoryPeer,
  UpdateInfo,
} from './types';
import { api } from './api';
import { applyTheme } from './theme';
import { getPrefs, setPrefs, usePrefs } from './prefs';
import { forgetBrokenZapi, trackHistory, trackMessage } from './zapi';
import { ToastHost, toast } from './toast';
import { WindowStrip } from './components/WindowStrip';
import { Sidebar } from './components/Sidebar';
import { BottomNav } from './components/BottomNav';
import { ChatPane } from './components/ChatPane';
import { Login } from './components/Login';
import { Settings } from './components/Settings';
import { QuickSettings } from './components/QuickSettings';
import { ProfilePanel } from './components/ProfilePanel';
import { ThemeStudio } from './components/ThemeStudio';
import { clearAvatarCache } from './components/Avatar';
import { Icon } from './components/Icons';
import { PeerView } from './components/PeerView';
import { StoryViewer } from './components/StoryViewer';

const PAGE_SIZE = 40;

function parseProxyLink(url: string): ProxyConfig | null {
  const raw = url.trim().replace(/^https:\/\/t\.me\//, 'tg://');
  if (!raw.startsWith('tg://proxy?')) return null;
  const params = new URLSearchParams(raw.slice('tg://proxy?'.length));
  const host = params.get('server')?.trim() ?? '';
  const port = Number(params.get('port') ?? '');
  const secret = (params.get('secret') ?? '').trim().replace(/^(dd|ee)/i, '');
  if (!host || !Number.isFinite(port) || port < 1 || port > 65535 || !/^[0-9a-f]+$/i.test(secret)) {
    return null;
  }
  return { type: 'mtproxy', host, port, secret };
}

type ChatCache = {
  items: MessageItem[];
  complete: boolean;
};

function Splash() {
  return (
    <div className="splash">
      <div className="splash-mark">
        <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
          <path
            d="M21 3 10.5 13.5M21 3l-6.4 18-4.1-8.5L2 8.4 21 3Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
      <p>MacGram</p>
      <span className="spinner" />
    </div>
  );
}

export default function App() {
  const prefs = usePrefs();
  const [settings, setSettings] = useState<SettingsModel | null>(null);
  const [proxyInvite, setProxyInvite] = useState<ProxyConfig | null>(null);
  const [auth, setAuth] = useState<AuthState>({ status: 'loading' });
  const [chats, setChats] = useState<ChatItem[]>([]);
  const [archived, setArchived] = useState<ChatItem[]>([]);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [stories, setStories] = useState<StoryPeer[]>([]);
  const [storyPeer, setStoryPeer] = useState<string | null>(null);
  const [folders, setFolders] = useState<FolderItem[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [systemDark, setSystemDark] = useState(false);
  const [section, setSection] = useState<Section>('chats');
  const [overlaySettings, setOverlaySettings] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [network, setNetwork] = useState<'online' | 'syncing' | 'offline'>('online');
  const [viewer, setViewer] = useState<{ info: PeerInfo; chat: ChatItem } | null>(null);

  const activeRef = useRef<string | null>(null);
  const loadToken = useRef(0);
  const cache = useRef(new Map<string, ChatCache>());
  const messagesRef = useRef<MessageItem[]>([]);
  const loadingMoreRef = useRef(false);
  const authRef = useRef(auth);
  const chatsRef = useRef<ChatItem[]>(chats);
  const senderNames = useRef(new Map<string, string>());

  const notify = useCallback((text: string) => toast(text), []);

  useEffect(() => {
    authRef.current = auth;
  }, [auth]);

  useEffect(() => {
    chatsRef.current = chats;
  }, [chats]);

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
      if (getPrefs().notifications === false) return;
    } catch (err) {
      setNetwork('offline');
      toast(String(err), 'error', 'Telegram недоступен');
    }
  }, []);

  const refreshFolders = useCallback(async () => {
    try {
      setFolders(await api.chats.folders());
    } catch {
      setFolders([]);
    }
  }, []);

  const refreshStories = useCallback(async () => {
    if (!getPrefs().showStories) {
      setStories([]);
      return;
    }
    try {
      setStories(await api.stories.feed());
    } catch {
      setStories([]);
    }
  }, []);

  const loadArchive = useCallback(async () => {
    setArchiveLoading(true);
    try {
      setArchived(await api.chats.archived());
    } catch (err) {
      toast(String(err), 'error', 'Архив недоступен');
    } finally {
      setArchiveLoading(false);
    }
  }, []);

  const toggleArchive = useCallback(
    (open: boolean) => {
      setArchiveOpen(open);
      if (open) void loadArchive();
    },
    [loadArchive],
  );

  const archiveChat = useCallback(
    async (id: string, archive: boolean) => {
      try {
        await api.chats.archive(id, archive);
        toast(archive ? 'Чат перемещён в архив' : 'Чат возвращён из архива', 'success');
        setChats((prev) => prev.filter((chat) => chat.id !== id));
        setArchived((prev) => prev.filter((chat) => chat.id !== id));
        await refreshChats();
        if (archiveOpen) await loadArchive();
      } catch (err) {
        toast(String(err), 'error', 'Не удалось изменить архив');
      }
    },
    [archiveOpen, loadArchive, refreshChats],
  );

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemDark(media.matches);
    const onMedia = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    media.addEventListener('change', onMedia);

    let disposed = false;
    const unsubs: Array<() => void> = [];

    api.settings.get().then(setSettings).catch((err) => toast(String(err), 'error'));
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

        if (!message.out && message.peerId) {
          trackMessage(message.peerId, message.date);
          if (message.senderName) senderNames.current.set(message.senderName, message.peerId);
        }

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
          if (!message.out && getPrefs().notifications) {
            const chat = chatsRef.current.find((item) => item.id === message.peerId);
            const title = chat?.title ?? message.senderName ?? 'Telegram';
            const body = getPrefs().previews
              ? message.text || 'Новое сообщение'
              : 'Новое сообщение';
            toast(body.slice(0, 180), 'info', title);
          }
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
  }, [refreshChats, writeCache]);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    api.app
      .takeProxyLink()
      .then((url) => {
        if (disposed || !url) return;
        const config = parseProxyLink(url);
        if (config) setProxyInvite(config);
      })
      .catch(() => undefined);
    api.app
      .onProxyLink((url) => {
        const config = parseProxyLink(url);
        if (config) setProxyInvite(config);
      })
      .then((stop) => {
        if (disposed) stop();
        else unlisten = stop;
      })
      .catch(() => undefined);
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    applyTheme(settings, prefs, systemDark);
  }, [settings, prefs, systemDark]);

  useEffect(() => {
    if (auth.status === 'ready') {
      refreshChats();
      refreshFolders();
      refreshStories();
      forgetBrokenZapi();
    } else {
      setChats([]);
      setFolders([]);
      setArchived([]);
      setArchiveOpen(false);
      setStories([]);
      setStoryPeer(null);
      setMessages([]);
      setActiveId(null);
      setSection('chats');
      setViewer(null);
      cache.current.clear();
      activeRef.current = null;
    }
  }, [auth.status, refreshChats, refreshFolders, refreshStories]);

  useEffect(() => {
    if (auth.status === 'error' && auth.error) toast(auth.error, 'error', 'Проблема с подключением');
  }, [auth.status, auth.error]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setViewer(null);
        setOverlaySettings(false);
        setQuickOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const openPeer = (peerInfo: PeerInfo, chat: ChatItem) => {
    setViewer({ info: peerInfo, chat });
  };

  const resolveTarget = async (target: { tg?: number | null; username?: string | null; url: string }) => {
    if (target.username) {
      const known = chatsRef.current.find(
        (chat) => chat.username && chat.username.toLowerCase() === target.username?.toLowerCase(),
      );
      if (known) {
        await openChat(known.id);
        return;
      }
    }
    if (target.tg != null) {
      const known = chatsRef.current.find((chat) => chat.id === String(target.tg));
      if (known) {
        await openChat(known.id);
        return;
      }
    }
    const label = target.username ? `@${target.username}` : target.tg != null ? `#${target.tg}` : target.url;
    toast(`Ссылка «${label}» не найдена среди ваших чатов. Открою её во внешнем Telegram.`, 'info', 'Ссылка');
    await api.app.openExternal(target.url);
  };

  const openChat = async (id: string) => {
    setSection('chats');
    setViewer(null);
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
      trackHistory(id, cached.items);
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
      trackHistory(id, items);
    } catch (err) {
      toast(String(err), 'error', 'Чат не загрузился');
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
      trackHistory(peerId, fresh);
    } catch (err) {
      toast(String(err), 'error', 'Не удалось загрузить историю');
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  };

  const sendMessage = async (
    text: string,
    options?: { entities?: import('./types').MessageEntity[]; replyTo?: number | null },
  ) => {
    const peerId = activeRef.current;
    if (!peerId) return;
    try {
      const message = await api.messages.send(peerId, text, options);
      setMessages((prev) => {
        if (prev.some((item) => item.id === message.id)) return prev;
        const next = [...prev, message];
        writeCache(peerId, next, false);
        return next;
      });
      trackMessage(peerId, message.date);
      setChats((prev) =>
        prev.map((chat) => (chat.id === peerId ? { ...chat, preview: text, date: message.date, unread: 0 } : chat)),
      );
    } catch (err) {
      toast(String(err) || 'Сообщение не отправлено', 'error', 'Не отправлено');
    }
  };

  const sendFile = async (path: string) => {
    const peerId = activeRef.current;
    if (!peerId) return;
    try {
      const message = await api.messages.sendMedia(peerId, path);
      setMessages((prev) => {
        if (prev.some((item) => item.id === message.id)) return prev;
        const next = [...prev, message];
        writeCache(peerId, next, false);
        return next;
      });
      const preview = message.media?.kind === 'photo' ? 'Фото' : message.media?.name || 'Файл';
      setChats((prev) =>
        prev.map((chat) => (chat.id === peerId ? { ...chat, preview, date: message.date, unread: 0 } : chat)),
      );
      toast('Файл отправлен', 'success');
    } catch (err) {
      toast(String(err) || 'Файл не отправлен', 'error', 'Не отправлено');
    }
  };

  const editMessage = async (
    message: MessageItem,
    text: string,
    entities: import('./types').MessageEntity[],
  ) => {
    try {
      const updated = await api.messages.edit(message.peerId, message.id, text, entities);
      const next = messagesRef.current.map((item) => (item.id === updated.id ? updated : item));
      setMessages(next);
      writeCache(message.peerId, next, false);
      toast('Сообщение изменено', 'success');
    } catch (err) {
      toast(String(err) || 'Не удалось изменить сообщение', 'error', 'Редактирование');
    }
  };

  const deleteMessage = async (message: MessageItem) => {
    try {
      await api.messages.delete(message.peerId, message.id);
      const next = messagesRef.current.filter((item) => item.id !== message.id);
      setMessages(next);
      writeCache(message.peerId, next, false);
      toast('Сообщение удалено', 'success');
    } catch (err) {
      toast(String(err) || 'Не удалось удалить сообщение', 'error', 'Удаление');
    }
  };

  const forwardMessage = async (message: MessageItem, targetId: string) => {
    try {
      const copy = await api.messages.forward(message.peerId, targetId, message.id);
      toast('Сообщение переслано', 'success');
      if (activeRef.current === targetId) {
        setMessages((prev) => {
          if (prev.some((item) => item.id === copy.id)) return prev;
          const next = [...prev, copy];
          writeCache(targetId, next, false);
          return next;
        });
      }
    } catch (err) {
      toast(String(err) || 'Не удалось переслать', 'error', 'Пересылка');
    }
  };

  const pinMessage = async (message: MessageItem) => {
    try {
      await api.messages.pin(message.peerId, message.id);
      toast('Сообщение закреплено', 'success');
    } catch (err) {
      toast(String(err) || 'Не удалось закрепить', 'error', 'Закрепление');
    }
  };

  const pressBotButton = async (message: MessageItem, data: string) => {
    const peerId = activeRef.current;
    if (!peerId) return;
    try {
      const answer = await api.messages.callback(peerId, message.id, data);
      if (answer) toast(answer, 'success');
    } catch (err) {
      toast(String(err), 'error');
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
          clearAvatarCache();
          await refreshChats();
          await refreshFolders();
        }
      }
    } catch (err) {
      toast(String(err), 'error', 'Настройки не сохранены');
    }
  };

  const applyThemePack = async (name: string, colors: Record<string, string>) => {
    await saveSettings({ telegramTheme: { name, colors } });
  };

  const connectProxyInvite = async () => {
    if (!proxyInvite) return;
    const config = proxyInvite;
    setProxyInvite(null);
    await saveSettings({ proxy: config });
    toast('Прокси подключён', 'success', 'MTProxy');
  };

  const declineProxyInvite = () => {
    setProxyInvite(null);
    toast('Прокси не подключён', 'info');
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
    try {
      const state = await api.auth.logout();
      setAuth(state);
      setSection('chats');
      setChats([]);
      setMessages([]);
      setActiveId(null);
      cache.current.clear();
      activeRef.current = null;
      clearAvatarCache();
      toast('Вы вышли из аккаунта', 'success');
    } catch (err) {
      toast(String(err), 'error', 'Не удалось выйти');
    }
  };

  const installUpdate = async () => {
    if (downloading) return;
    setDownloading(true);
    setDownloadProgress(0);
    try {
      const result = await api.update.install();
      if (result.status === 'opened') toast('Установщик открыт', 'success');
      else if (result.status === 'external') toast('Открыл страницу релиза — скачайте установщик вручную', 'info');
      else toast(result.error || 'Не удалось установить обновление', 'error');
    } catch (err) {
      toast(String(err), 'error');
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
        toast(`Доступно обновление v${value.version}`, 'success', 'Обновление');
      } else {
        toast('Установлена последняя версия', 'success');
      }
    } catch (err) {
      toast(String(err), 'error', 'Проверка обновлений');
    }
  };

  const stepChat = (delta: number) => {
    const list = chatsRef.current;
    if (!list.length) return;
    const index = list.findIndex((chat) => chat.id === activeRef.current);
    const from = index === -1 ? (delta > 0 ? -1 : 0) : index;
    const next = list[Math.max(0, Math.min(list.length - 1, from + delta))];
    if (next) void openChat(next.id);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const mod = event.metaKey || event.ctrlKey;
      const target = event.target as HTMLElement | null;
      const typing = Boolean(
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable),
      );

      if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
        event.preventDefault();
        stepChat(event.key === 'ArrowUp' ? -1 : 1);
        return;
      }
      if (!mod) return;

      switch (event.key.toLowerCase()) {
        case ',':
          event.preventDefault();
          setSection((prev) => (prev === 'settings' ? 'chats' : 'settings'));
          break;
        case 'k':
          event.preventDefault();
          setSection('chats');
          window.dispatchEvent(new CustomEvent('macgram:search-chats'));
          break;
        case 'f':
          if (typing) return;
          event.preventDefault();
          window.dispatchEvent(new CustomEvent('macgram:search-chat'));
          break;
        case 'm':
          event.preventDefault();
          api.win.minimize().catch(() => undefined);
          break;
        case '1':
        case '2':
        case '3': {
          event.preventDefault();
          const tabs: Section[] = ['chats', 'profile', 'settings'];
          setSection(tabs[Number(event.key) - 1]);
          break;
        }
        default:
          break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const activeChat = useMemo(() => chats.find((chat) => chat.id === activeId) ?? null, [chats, activeId]);
  const totalUnread = useMemo(() => chats.reduce((sum, chat) => sum + chat.unread, 0), [chats]);
  const profile: Profile | undefined = auth.profile;
  const online = auth.status === 'ready';
  const proxyState: 'off' | 'on' | 'connecting' = settings?.proxy
    ? network === 'online' && online
      ? 'on'
      : 'connecting'
    : 'off';
  const openProxySettings = () => {
    setSection('settings');
    window.dispatchEvent(new Event('macgram:open-proxy'));
  };
  const proxyTitle =
    proxyState === 'on'
      ? 'Прокси включён'
      : proxyState === 'connecting'
        ? 'Прокси подключается'
        : 'Прокси отключён';

  if (!settings)
    return (
      <div className="app">
        <WindowStrip />
        <Splash />
      </div>
    );

  const toggleSettings = () => {
    if (auth.status === 'ready') setSection((prev) => (prev === 'settings' ? 'chats' : 'settings'));
    else setOverlaySettings((value) => !value);
  };

  const closeChat = () => {
    activeRef.current = null;
    loadToken.current += 1;
    setActiveId(null);
    setMessages([]);
    setHasMore(false);
    setLoadingMessages(false);
  };

  const setThemeMode = (mode: SettingsModel['themeMode']) => {
    void saveSettings({ themeMode: mode });
  };

  return (
    <div className="app" data-section={section}>
      {auth.status !== 'ready' && <WindowStrip />}
      <main className="app-body">
        {auth.status === 'ready' ? (
          <div className="workspace">
            <aside className="sidebar">
              <WindowStrip />
              <div className="sidebar-body" key={section}>
                {section === 'chats' && (
                  <Sidebar
                    chats={chats}
                    archived={archived}
                    archiveOpen={archiveOpen}
                    archiveLoading={archiveLoading}
                    folders={folders}
                    activeId={activeId}
                    network={network}
                    prefs={prefs}
                    stories={stories}
                    update={updateDismissed ? null : update}
                    updateProgress={downloadProgress}
                    downloading={downloading}
                    onSelect={openChat}
                    onStory={setStoryPeer}
                    onSettings={toggleSettings}
                    onInstall={installUpdate}
                    onDismissUpdate={() => setUpdateDismissed(true)}
                    onArchiveToggle={toggleArchive}
                    onArchiveChat={archiveChat}
                  />
                )}
                {section === 'settings' && (
                  <Settings
                    settings={settings}
                    prefs={prefs}
                    profile={profile}
                    online={online}
                    onSave={saveSettings}
                    onLogout={logout}
                    onClose={() => setSection('chats')}
                    onCheckUpdates={checkUpdates}
                    onOpenTheme={() => setSection('theme')}
                  />
                )}
                {section === 'profile' && (
                  <ProfilePanel
                    profile={profile}
                    settings={settings}
                    prefs={prefs}
                    online={online}
                    onOpenSettings={() => setSection('settings')}
                    onOpenTheme={() => setSection('theme')}
                    onLogout={logout}
                    onBio={(value) => setPrefs({ bio: value })}
                    onThemeMode={setThemeMode}
                  />
                )}
                {section === 'theme' && (
                  <ThemeStudio
                    settings={settings}
                    onApply={applyThemePack}
                    onClose={() => setSection('settings')}
                  />
                )}
              </div>
              <BottomNav
                section={section}
                onSelect={(next) => setSection(next)}
                unread={totalUnread}
                prefs={prefs}
                profileName={profile?.name}
                profileId={profile?.id}
              />
              <button
                className={`proxy-fab ${proxyState}`}
                onClick={openProxySettings}
                title={proxyTitle}
                aria-label={proxyTitle}
              >
                {proxyState === 'connecting' ? <span className="proxy-fab-spinner" /> : <span className="proxy-fab-dot" />}
                <Icon name={proxyState === 'off' ? 'ban' : 'globe'} size={14} />
              </button>
            </aside>

            <ChatPane
              key={activeId ?? 'empty'}
              chat={activeChat}
              chats={chats}
              messages={messages}
              loading={loadingMessages}
              loadingMore={loadingMore}
              hasMore={hasMore}
              premium={Boolean(profile?.premium)}
              myName={profile?.name ?? ''}
              stories={stories}
              onSend={sendMessage}
              onSendFile={sendFile}
              onStory={setStoryPeer}
              onLoadMore={loadMore}
              onBack={closeChat}
              onSettings={() => setQuickOpen(true)}
              onBotButton={pressBotButton}
              onTgLink={resolveTarget}
              onOpenPeer={openPeer}
              onEditMessage={editMessage}
              onDeleteMessage={deleteMessage}
              onForwardMessage={forwardMessage}
              onPinMessage={pinMessage}
            />

            {viewer && (
              <PeerView
                info={viewer.info}
                chat={viewer.chat}
                premium={Boolean(profile?.premium)}
                onClose={() => setViewer(null)}
                onOpenChat={() => openChat(viewer.chat.id)}
                onTgLink={resolveTarget}
              />
            )}

            {storyPeer && stories.length > 0 && (
              <StoryViewer peers={stories} startPeerId={storyPeer} onClose={() => setStoryPeer(null)} />
            )}
          </div>
        ) : auth.status === 'loading' || auth.status === 'error' ? (
          auth.status === 'error' ? (
            <FetchingFailed error={auth.error} onRetry={() => {
              setAuth({ status: 'loading' });
              api.auth.state().then(setAuth).catch((err) => setAuth({ status: 'error', error: String(err) }));
            }} />
          ) : (
            <Splash />
          )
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
                prefs={prefs}
                profile={auth.profile}
                online={false}
                onSave={saveSettings}
                onLogout={logout}
                onClose={() => setOverlaySettings(false)}
                onCheckUpdates={checkUpdates}
                onOpenTheme={() => {
                  setOverlaySettings(false);
                  setSection('theme');
                }}
              />
            </div>
          </div>
        )}
      </main>

      {quickOpen && (
        <QuickSettings
          settings={settings}
          prefs={prefs}
          onSave={saveSettings}
          onPrefs={(patch) => setPrefs(patch)}
          onClose={() => setQuickOpen(false)}
        />
      )}

      {proxyInvite && (
        <div className="proxy-invite-backdrop" onClick={declineProxyInvite}>
          <div
            className="proxy-invite"
            role="dialog"
            aria-modal="true"
            aria-labelledby="proxy-invite-title"
            onClick={(event) => event.stopPropagation()}
          >
            <span className="proxy-invite-kicker">Ссылка tg://proxy</span>
            <h2 id="proxy-invite-title">Подключить прокси?</h2>
            <p className="proxy-invite-lead">
              {proxyInvite.host}:{proxyInvite.port}
            </p>
            <dl className="proxy-invite-rows">
              <div>
                <dt>Тип</dt>
                <dd>MTProxy</dd>
              </div>
              <div>
                <dt>Сервер</dt>
                <dd>{proxyInvite.host}</dd>
              </div>
              <div>
                <dt>Порт</dt>
                <dd>{proxyInvite.port}</dd>
              </div>
              <div>
                <dt>Секрет</dt>
                <dd>{proxyInvite.secret ? `${proxyInvite.secret.slice(0, 4)}…${proxyInvite.secret.slice(-4)}` : '—'}</dd>
              </div>
            </dl>
            <p className="proxy-invite-note">
              Трафик Telegram пойдёт через этот прокси. Отключить можно в настройках или кнопкой снизу слева.
            </p>
            <div className="proxy-invite-actions">
              <button className="pill-btn soft" onClick={declineProxyInvite}>
                Отказаться
              </button>
              <button className="pill-btn primary" onClick={connectProxyInvite}>
                Подключить
              </button>
            </div>
          </div>
        </div>
      )}

      <ToastHost />
    </div>
  );
}

function FetchingFailed({ error, onRetry }: { error?: string; onRetry: () => void }) {
  return (
    <div className="login">
      <div className="login-card">
        <div className="login-brand">
          <div className="login-logo warn">!</div>
          <div>
            <h1>Не удалось подключиться</h1>
            <p>{error ?? 'Проверьте соединение или параметры прокси'}</p>
          </div>
        </div>
        <button className="pill-btn primary wide" onClick={onRetry}>
          Повторить
        </button>
      </div>
    </div>
  );
}
