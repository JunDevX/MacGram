import { useEffect, useRef, useState } from 'react';
import { api } from '../api';

type Props = {
  peerId: string;
  title: string;
  size?: number;
  premium?: boolean;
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

export function Avatar({ peerId, title, size = 42, premium, className }: Props) {
  const [url, setUrl] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const requested = useRef(false);

  useEffect(() => {
    setUrl(null);
    requested.current = false;
  }, [peerId]);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting || requested.current) return;
        requested.current = true;
        api.chats
          .avatar(peerId)
          .then((value) => setUrl(value ? api.media.src(value) : null))
          .catch(() => undefined);
        observer.disconnect();
      },
      { rootMargin: '120px' },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [peerId]);

  const hue = hueOf(peerId);
  const background = `linear-gradient(145deg, hsl(${hue} 72% 64%), hsl(${(hue + 42) % 360} 68% 50%))`;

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
          ★
        </i>
      )}
    </div>
  );
}
