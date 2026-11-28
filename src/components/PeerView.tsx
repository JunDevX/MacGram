import { useEffect, useState } from 'react';
import type { ChatItem, PeerInfo } from '../types';
import { formatDay } from '../api';
import { Avatar } from './Avatar';
import { Icon } from './Icons';
import { usePrefs } from '../prefs';
import { toast } from '../toast';
import { RichText } from '../rich';

type Props = {
  info: PeerInfo;
  chat: ChatItem;
  premium: boolean;
  onClose: () => void;
  onOpenChat: () => void;
  onTgLink: (target: { tg?: number | null; username?: string | null; url: string }) => void;
};

export function PeerView({ info, chat, premium, onClose, onOpenChat, onTgLink }: Props) {
  const prefs = usePrefs();
  const [tab, setTab] = useState<'about' | 'stories'>('about');
  const [lastSeen, setLastSeen] = useState<string>('');

  useEffect(() => {
    if (chat.date) setLastSeen(formatDay(chat.date));
  }, [chat.date]);

  const isChannel = chat.kind === 'channel';
  const isUser = chat.kind === 'user';
  const participants = info.participants?.toLocaleString('ru-RU') ?? '—';

  return (
    <div className="peer-overlay" onClick={onClose}>
      <aside className="peer-window" onClick={(event) => event.stopPropagation()}>
        <header className="peer-head">
          <button className="round-btn ghost" onClick={onClose} aria-label="Закрыть">
            <Icon name="arrowLeft" size={16} />
          </button>
          <b>{isUser ? 'Профиль' : isChannel ? 'Канал' : 'Группа'}</b>
          <button
            className="round-btn ghost"
            onClick={() => toast('Дополнительные действия доступны в официальном клиенте', 'info')}
            aria-label="Ещё"
          >
            <Icon name="more" size={16} />
          </button>
        </header>

        <div className="peer-scroll">
          <div className="peer-hero peer-hero-soft">
            <Avatar
              peerId={chat.id}
              title={chat.title}
              size={108}
              premium={chat.premium || Boolean(info.premium)}
              online={isUser ? chat.online : undefined}
            />
            <h2>
              {chat.title}
              {chat.verified && (
                <span className="verified" title="Подтверждённый аккаунт">
                  <Icon name="check" size={9} />
                </span>
              )}
            </h2>
            {info.username && (
              <a
                className="peer-username"
                href="#"
                onClick={(event) => {
                  event.preventDefault();
                  onTgLink({ username: info.username ?? null, url: `https://t.me/${info.username}` });
                }}
              >
                @{info.username}
              </a>
            )}
            <p className="peer-lastseen">
              {isUser
                ? chat.online
                  ? 'в сети'
                  : lastSeen
                    ? `был(а) в ${lastSeen}`
                    : 'был(а) недавно'
                : info.participants
                  ? `${participants} ${isChannel ? 'подписчиков' : 'участников'}`
                  : isChannel
                    ? 'канал'
                    : 'группа'}
            </p>
            <div className="peer-actions">
              <button className="peer-action" onClick={onOpenChat}>
                <span>
                  <Icon name="chat" size={17} />
                </span>
                Чат
              </button>
              {isChannel && (
                <button
                  className="peer-action"
                  onClick={() => toast('Уведомления: включены', 'success')}
                >
                  <span>
                    <Icon name="bell" size={17} />
                  </span>
                  Уведомл.
                </button>
              )}
              <button className="peer-action" onClick={onOpenChat}>
                <span>
                  <Icon name="phone" size={17} />
                </span>
                Звонок
              </button>
              <button
                className="peer-action"
                onClick={() => toast('Меню управления — в официальном клиенте Telegram', 'info')}
              >
                <span>
                  <Icon name="more" size={17} />
                </span>
                Ещё
              </button>
            </div>
          </div>

          <div className="peer-tabs">
            <button className={tab === 'about' ? 'active' : ''} onClick={() => setTab('about')}>
              {isUser ? 'О себе' : 'Описание'}
            </button>
            {prefs.showStories && (
              <button className={tab === 'stories' ? 'active' : ''} onClick={() => setTab('stories')}>
                Истории
              </button>
            )}
          </div>

          {tab === 'about' && (
            <div className="peer-block">
              {info.about ? (
                <RichText text={info.about} onTgLink={onTgLink} onToast={(text) => toast(text, 'error')} />
              ) : (
                <p className="hint">
                  {isUser ? 'Пользователь не указал информацию о себе.' : 'Описание не заполнено.'}
                </p>
              )}
              <div className="peer-rows">
                <div className="peer-row">
                  <span className="sheet-row-icon">
                    <Icon name="at" size={16} />
                  </span>
                  <span>Ссылка</span>
                  <small>t.me/{info.username ?? '—'}</small>
                </div>
                {isUser ? (
                  <>
                    <div className="peer-row">
                      <span className="sheet-row-icon">
                        <Icon name="phone" size={16} />
                      </span>
                      <span>Номер</span>
                      <small>{info.premium ? 'скрыт со стороны Telegram' : 'недоступен'}</small>
                    </div>
                    <div className="peer-row">
                      <span className="sheet-row-icon">
                        <Icon name="lock" size={16} />
                      </span>
                      <span>Секретный чат</span>
                      <small>только в Telegram</small>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="peer-row">
                      <span className="sheet-row-icon">
                        <Icon name="users" size={16} />
                      </span>
                      <span>{isChannel ? 'Подписчики' : 'Участники'}</span>
                      <small>{participants}</small>
                    </div>
                    <div className="peer-row">
                      <span className="sheet-row-icon">
                        <Icon name="shield" size={16} />
                      </span>
                      <span>Администраторы</span>
                      <small>{info.admins?.toLocaleString('ru-RU') ?? '—'}</small>
                    </div>
                    <div className="peer-row">
                      <span className="sheet-row-icon">
                        <Icon name="megaphone" size={16} />
                      </span>
                      <span>Писать могут</span>
                      <small>{info.canPost ? 'все участники' : 'только администраторы'}</small>
                    </div>
                    {info.linkedTitle && (
                      <div className="peer-row">
                        <span className="sheet-row-icon">
                          <Icon name="link" size={16} />
                        </span>
                        <span>Обсуждение</span>
                        <small>{info.linkedTitle}</small>
                      </div>
                    )}
                  </>
                )}
              </div>
              {info.isAdmin && (
                <div className="peer-admin-note">
                  <Icon name="shield" size={15} />
                  <span>Вы администратор — управление доступно в разделе «Редактировать канал».</span>
                </div>
              )}
            </div>
          )}

          {tab === 'stories' && (
            <div className="peer-stories-empty">
              <Icon name="image" size={30} />
              <p>Истории доступны только в официальном клиенте Telegram.</p>
              {premium && <span className="hint">Premium-функции историй настраиваются в Telegram.</span>}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
