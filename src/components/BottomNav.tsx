import { useState } from 'react';
import type { NavTab, Prefs, Section } from '../types';
import { setPrefs } from '../prefs';
import { toast } from '../toast';
import { Avatar } from './Avatar';
import { Icon } from './Icons';

type Props = {
  section: Section;
  unread: number;
  prefs: Prefs;
  profileName?: string;
  profileId?: string;
  onSelect: (section: Section) => void;
};

const META: Record<NavTab, { label: string; icon: string }> = {
  chats: { label: 'Чаты', icon: 'chat' },
  profile: { label: 'Профиль', icon: 'user' },
  settings: { label: 'Настройки', icon: 'sliders' },
};

export function BottomNav({ section, unread, prefs, profileName, profileId, onSelect }: Props) {
  const [menu, setMenu] = useState<{ tab: NavTab; x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState<NavTab | null>(null);
  const [hiddenMenu, setHiddenMenu] = useState(false);

  const visible = prefs.navOrder.filter((tab) => !prefs.navHidden.includes(tab));
  const hidden = prefs.navOrder.filter((tab) => prefs.navHidden.includes(tab));

  const hideTab = (tab: NavTab) => {
    setPrefs({ navHidden: [...prefs.navHidden, tab] });
    toast(`Кнопка «${META[tab].label}» скрыта. Верните её через ⋯ рядом с меню.`, 'info', 'Меню');
    if (section === tab) onSelect('chats');
    setMenu(null);
  };

  const restoreTab = (tab: NavTab) => {
    setPrefs({ navHidden: prefs.navHidden.filter((item) => item !== tab) });
    toast(`Кнопка «${META[tab].label}» снова в меню`, 'success');
  };

  const move = (from: NavTab, to: NavTab) => {
    if (from === to) return;
    const order = prefs.navOrder.filter((tab) => tab !== from);
    const index = order.indexOf(to);
    order.splice(index < 0 ? order.length : index, 0, from);
    setPrefs({ navOrder: order });
  };

  return (
    <div className="bottom-nav-wrap">
      <nav className="bottom-nav" onContextMenu={(event) => event.preventDefault()}>
        {visible.map((tab) => {
          const active = section === tab || (tab === 'settings' && section === 'theme');
          return (
            <button
              key={tab}
              draggable
              className={`nav-tab${active ? ' active' : ''}${dragging === tab ? ' dragging' : ''}`}
              onClick={() => onSelect(tab)}
              onContextMenu={(event) => {
                event.preventDefault();
                setMenu({ tab, x: event.clientX, y: event.clientY });
              }}
              onDragStart={(event) => {
                setDragging(tab);
                event.dataTransfer.effectAllowed = 'move';
                event.dataTransfer.setData('text/plain', tab);
              }}
              onDragEnd={() => setDragging(null)}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                const from = (event.dataTransfer.getData('text/plain') || dragging) as NavTab | null;
                if (from) move(from, tab);
                setDragging(null);
              }}
              aria-current={active ? 'page' : undefined}
              title={`${META[tab].label} — ПКМ: скрыть, потяните: поменять порядок`}
            >
              <span className="nav-icon">
                {tab === 'profile' ? (
                  <Avatar
                    peerId={profileId ?? 'me'}
                    title={profileName ?? 'Профиль'}
                    size={22}
                    className="nav-avatar"
                  />
                ) : (
                  <Icon name={META[tab].icon} size={20} />
                )}
                {tab === 'chats' && unread > 0 && <i className="nav-badge">{unread > 99 ? '99+' : unread}</i>}
              </span>
              <span className="nav-label">{META[tab].label}</span>
            </button>
          );
        })}

        {hidden.length > 0 && (
          <button
            className="nav-more"
            onClick={() => setHiddenMenu((value) => !value)}
            aria-label="Скрытые кнопки"
            title="Скрытые кнопки"
          >
            <Icon name="more" size={18} />
          </button>
        )}
      </nav>

      {hiddenMenu && hidden.length > 0 && (
        <div className="hidden-tabs" onMouseLeave={() => setHiddenMenu(false)}>
          {hidden.map((tab) => (
            <button key={tab} onClick={() => restoreTab(tab)}>
              <Icon name={META[tab].icon} size={14} />
              {META[tab].label}
              <Icon name="plus" size={13} />
            </button>
          ))}
        </div>
      )}

      {menu && (
        <>
          <div className="menu-backdrop" onClick={() => setMenu(null)} onContextMenu={(event) => { event.preventDefault(); setMenu(null); }} />
          <div
            className="context-menu nav-menu"
            style={{ left: Math.min(menu.x, window.innerWidth - 210), top: Math.max(12, menu.y - 110) }}
          >
            <button onClick={() => { onSelect(menu.tab); setMenu(null); }}>
              <Icon name={META[menu.tab].icon} size={15} /> Открыть «{META[menu.tab].label}»
            </button>
            <button onClick={() => hideTab(menu.tab)}>
              <Icon name="eyeOff" size={15} /> Скрыть кнопку
            </button>
          </div>
        </>
      )}
    </div>
  );
}
