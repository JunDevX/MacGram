'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChatItem, MediaInfo, MessageItem } from './types';
import { ALL_EMOJI, EMOJI_PACKS, isKnownEmoji } from './emoji';
import { Icon } from './components/Icons';

export type Segment =
  | { type: 'text'; value: string }
  | { type: 'emoji'; value: string }
  | { type: 'link'; value: string; url: string; tg?: number | null; username?: string | null }
  | { type: 'mention'; value: string };

const REGEX =
  /(https?:\/\/[^\s<>"'В«В»]+|tg:\/\/[^\s<>"'В«В»]+|(?:www\.)[^\s<>"'В«В»]+|(?<![\w@/.])@[A-Za-z][A-Za-z0-9_]{3,31}\b|t\.me\/[A-Za-z0-9_+/]+|\+?\d[\d\s()\-]{8,}\d)/g;

const EMOJI_GROUP = new RegExp(`(${ALL_EMOJI.map((emoji) => emoji.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'g');

function splitEmoji(text: string): Segment[] {
  const parts: Segment[] = [];
  for (const chunk of text.split(EMOJI_GROUP)) {
    if (!chunk) continue;
    if (isKnownEmoji(chunk)) parts.push({ type: 'emoji', value: chunk });
    else parts.push({ type: 'text', value: chunk });
  }
  return parts;
}

function phoneUrl(value: string): string {
  return `tel:${value.replace(/[^\d+]/g, '')}`;
}

export function parseText(raw: string): Segment[] {
  const text = raw ?? '';
  const segments: Segment[] = [];
  let last = 0;
  for (const match of text.matchAll(REGEX)) {
    const index = match.index ?? 0;
    const value = match[0];
    if (index > last) segments.push(...splitEmoji(text.slice(last, index)));
    const trimmed = value.replace(/[.,:;!?)\]]+$/, '');
    if (/^https?:\/\//i.test(trimmed) || /^www\./i.test(trimmed)) {
      const url = /^www\./i.test(trimmed) ? `https://${trimmed}` : trimmed;
      const tg = url.match(/t\.me\/(?:c\/)?(\d+)/);
      const username = url.match(/^(?:https?:\/\/)?(?:t\.me|telegram\.me)\/([A-Za-z0-9_]{3,32})\/?$/);
      segments.push({
        type: 'link',
        value: trimmed,
        url,
        tg: tg ? Number(tg[1]) : null,
        username: username ? username[1] : null,
      });
    } else if (/^tg:\/\//i.test(trimmed)) {
      const tg = trimmed.match(/tg:\/\/resolve\?domain=([A-Za-z0-9_]+)/);
      segments.push({ type: 'link', value: trimmed, url: trimmed, tg: null, username: tg ? tg[1] : null });
    } else if (/^t\.me\//i.test(trimmed)) {
      const rest = trimmed.slice(5).replace(/\//g, '');
      segments.push({ type: 'link', value: trimmed, url: `https://${trimmed}`, tg: null, username: rest });
    } else if (trimmed.startsWith('@')) {
      segments.push({ type: 'mention', value: trimmed });
    } else {
      segments.push({ type: 'link', value: trimmed, url: phoneUrl(trimmed) });
    }
    if (trimmed.length !== value.length) segments.push({ type: 'text', value: value.slice(trimmed.length) });
    last = index + value.length;
  }
  if (last < text.length) segments.push(...splitEmoji(text.slice(last)));
  return segments;
}

const emojiCache = new Map<string, string | null>();
type Props = {
  text: string;
  largeEmoji?: boolean;
  onTgLink: (target: { tg?: number | null; username?: string | null; url: string }) => void;
  onToast: (text: string) => void;
};

export function RichText({ text, largeEmoji, onTgLink, onToast }: Props) {
  const segments = useMemo(() => parseText(text), [text]);
  const onlyEmoji = segments.every((segment) => segment.type === 'emoji' || (segment.type === 'text' && !segment.value.trim()));

  return (
    <div className={`rich-text${onlyEmoji && largeEmoji ? ' large-emoji' : ''}`}>
      {segments.map((segment, index) => {
        if (segment.type === 'emoji') return <span key={index} className="emoji">{segment.value}</span>;
        if (segment.type === 'text') return <span key={index}>{segment.value}</span>;
        if (segment.type === 'mention') {
          const username = segment.value.slice(1);
          return (
            <a
              key={index}
              href="#"
              className="msg-link"
              onClick={(event) => {
                event.preventDefault();
                onTgLink({ username, url: segment.value });
              }}
            >
              {segment.value}
            </a>
          );
        }
        const isTg = segment.tg != null || segment.username != null || segment.url.startsWith('tg://');
        const external = /^https?:\/\//i.test(segment.url) && !isTg;
        return (
          <a
            key={index}
            href={segment.url}
            className="msg-link"
            onClick={(event) => {
              event.preventDefault();
              if (isTg) {
                onTgLink({ tg: segment.tg ?? null, username: segment.username ?? null, url: segment.url });
                return;
              }
              import('./api').then(({ api }) => {
                if (segment.url.startsWith('tel:')) {
                  api.app.openExternal(segment.url).catch((err) => onToast(String(err)));
                  return;
                }
                api.app.openExternal(segment.url).catch((err) => onToast(String(err)));
              });
              void external;
            }}
          >
            {segment.value}
          </a>
        );
      })}
    </div>
  );
}

const IMAGE_EXT = /\.(png|jpe?g|webp|gif)$/i;

export function EmojiImage({ docId, size = 20 }: { docId: string; size?: number }) {
  void docId;
  void size;
  return null;
}

type PickerProps = {
  onPick: (value: string) => void;
  onClose: () => void;
  premiumPacks: PremiumPack[];
  onPremium: () => void;
};

export type PremiumPack = { id: string; title: string; kind: 'emoji' | 'sticker'; count: number };

const RECENT_KEY = 'macgram.recentEmoji';

function recentEmoji(): string[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]') as string[];
  } catch {
    return [];
  }
}

export function storeRecent(emoji: string) {
  const list = [emoji, ...recentEmoji().filter((item) => item !== emoji)].slice(0, 32);
  localStorage.setItem(RECENT_KEY, JSON.stringify(list));
}

export function EmojiPicker({ onPick, onClose, premiumPacks, onPremium }: PickerProps) {
  const [tab, setTab] = useState<string>('recent');
  const [query, setQuery] = useState('');
  const recent = recentEmoji();

  const items = useMemo(() => {
    if (query.trim()) return ALL_EMOJI;
    if (tab === 'recent') return recent;
    const pack = EMOJI_PACKS.find((item) => item.id === tab);
    return pack ? pack.items : [];
  }, [tab, query, recent.length]);

  return (
    <div className="emoji-picker" onClick={(event) => event.stopPropagation()}>
      <div className="emoji-toolbar">
        <button className={tab === 'recent' ? 'active' : ''} onClick={() => setTab('recent')} title="Недавние">
          <Icon name="clock" size={15} />
        </button>
        {EMOJI_PACKS.map((pack) => (
          <button
            key={pack.id}
            className={tab === pack.id ? 'active' : ''}
            onClick={() => setTab(pack.id)}
            title={pack.name}
          >
            <span>{pack.cover}</span>
          </button>
        ))}
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Поиск"
          spellCheck={false}
        />
        <button className="emoji-close" onClick={onClose} title="Закрыть">
          <Icon name="close" size={13} />
        </button>
      </div>

      <div className="emoji-scroll">
        {items.length === 0 && <p className="emoji-empty">Здесь появятся ваши недавние эмодзи</p>}
        <div className="emoji-grid">
          {items.map((emoji, index) => (
            <button
              key={`${emoji}-${index}`}
              onClick={() => {
                storeRecent(emoji);
                onPick(emoji);
              }}
            >
              {emoji}
            </button>
          ))}
        </div>

        <div className="emoji-premium">
          <div className="emoji-premium-head">
            <b>Премиум-эмодзи и стикеры</b>
            <button className="pill-btn soft" onClick={onPremium}>
              Открыть паки
            </button>
          </div>
          {premiumPacks.length === 0 ? (
            <p className="hint">
              Здесь появятся паки анимированных и статичных эмодзи и стикеров из вашего аккаунта Telegram.
            </p>
          ) : (
            <div className="emoji-pack-list">
              {premiumPacks.slice(0, 12).map((pack) => (
                <button key={pack.id} className="emoji-pack">
                  <span className="emoji-pack-cover">
              <Icon name={pack.kind === 'emoji' ? 'emoji' : 'sticker'} size={16} />
            </span>
                  <span className="emoji-pack-text">
                    <b>{pack.title}</b>
                    <small>{pack.count} · {pack.kind === 'emoji' ? 'эмодзи' : 'стикеры'}</small>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export type { ChatItem, MediaInfo, MessageItem };
