import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { Icon } from './Icons';

type Props = {
  peerId: string;
  title: string;
  size?: number;
  premium?: boolean;
  online?: boolean;
  className?: string;
};

function hueOf(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) hash = (hash * 31 + value.charCodeAt(i)) % 360;
  return hash;
}

function initialsOf(title: string): string {
  const words = title.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

const cache = new Map<string, string | null>();

export function Avatar({ peerId, title, size = 42, premium, online, className }: Props) {
  const [url, setUrl] = useState<string | null>(cache.get(peerId) ?? null);
  const ref = useRef<HTMLDivElement>(null);
  const requested = useRef(false);

  useEffect(() => {
    setUrl(cache.get(peerId) ?? null);
    requested.current = false;
  }, [peerId]);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (cache.has(peerId)) {
      setUrl(cache.get(peerId) ?? null);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting || requested.current) return;
        requested.current = true;
        api.chats
          .avatar(peerId)
          .then((value) => {
            const src = value ? api.media.src(value) : null;
            cache.set(peerId, src);
            setUrl(src);
          })
          .catch(() => undefined);
        observer.disconnect();
      },
      { rootMargin: '160px' },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [peerId]);

  const hue = hueOf(peerId);
  const background = `linear-gradient(150deg, hsl(${hue} 74% 66%), hsl(${(hue + 48) % 360} 70% 48%))`;
  const inset = size >= 64 ? 2 : 1.5;

  return (
    <div
      ref={ref}
      className={`avatar${className ? ` ${className}` : ''}`}
      style={{ width: size, height: size, background: url ? undefined : background }}
    >
      {url ? (
        <img src={url} alt="" draggable={false} />
      ) : (
        <span style={{ fontSize: Math.max(10, Math.round(size * 0.34)) }}>{initialsOf(title)}</span>
      )}
      {premium && (
        <i className="avatar-premium" title="Telegram Premium">
          <Icon name="star" size={Math.max(8, Math.round(size * 0.2))} strokeWidth={1.6} />
        </i>
      )}
      {online && (
        <i
          className="avatar-online"
          title="В сети"
          style={{ width: Math.max(9, size * 0.26), height: Math.max(9, size * 0.26), borderWidth: inset }}
        />
      )}
    </div>
  );
}

export function clearAvatarCache() {
  cache.clear();
}
