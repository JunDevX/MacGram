import type { CSSProperties } from 'react';

const PATHS: Record<string, string> = {
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM16 16l4.5 4.5',
  sliders: 'M4 21v-6M4 11V3M12 21v-9M12 8V3M20 21v-4M20 13V3M2 15h4M10 8h4M18 17h4',
  send: 'M21.5 3 10.8 13.7M21.5 3l-6.7 18.4-4-8.7-8.8-3.1L21.5 3Z',
  star: 'M12 3.2l2.6 5.4 6 .9-4.3 4.2 1 6-5.3-2.8-5.3 2.8 1-6L3.4 9.5l6-.9L12 3.2Z',
  github:
    'M9 19.2c-4 1.2-4-2-6-2.4m12 5V18c0-1 .1-1.5-.5-2 2.8-.3 5.5-1.4 5.5-6a4.7 4.7 0 0 0-1.3-3.2 4.3 4.3 0 0 0-.1-3.3s-1-.3-3.4 1.3a11.6 11.6 0 0 0-6 0C6.8 1.2 5.8 1.5 5.8 1.5a4.3 4.3 0 0 0-.1 3.3A4.7 4.7 0 0 0 4.4 8c0 4.6 2.7 5.7 5.5 6-.6.5-.6 1.1-.5 2v3.3',
  download: 'M12 3v12m0 0 4.5-4.5M12 15l-4.5-4.5M4 20h16',
  close: 'M6 6l12 12M18 6 6 18',
  minimize: 'M5 12h14',
  maximize: 'M5 5h14v14H5z',
  restore: 'M8 8h11v11H8zM5 16V5h11',
  chevronLeft: 'M15 5l-7 7 7 7',
  chevronRight: 'M9 5l7 7-7 7',
  logout: 'M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11',
  image: 'M4 5h16v14H4zM4 15l4.5-4.5 3 3L15 10l5 5M8.5 9.5h.01',
  file: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Zm0 0v5h5',
  mic: 'M12 4a3 3 0 0 1 3 3v4a3 3 0 0 1-6 0V7a3 3 0 0 1 3-3ZM5 11a7 7 0 0 0 14 0M12 18v3',
  play: 'M8 5l11 7-11 7V5Z',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.5 1.5M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.5-1.5',
  pin: 'M12 17v4M8 3h8l-1 6 4 4H5l4-4-1-6Z',
  check: 'M5 13l4 4L19 7',
  refresh: 'M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5',
  shield: 'M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3Z',
  sun: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10ZM12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4',
  moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z',
  monitor: 'M3 5h18v11H3zM9 20h6M12 16v4',
  paperclip: 'M9 12.5l6.4-6.4a3 3 0 1 1 4.2 4.2L11 19a5 5 0 1 1-7-7l8-8',
  palette: 'M12 3a9 9 0 1 0 0 18c1.4 0 2-.9 2-1.8 0-1.6-1.5-1.9-1.5-3 0-.9.7-1.6 1.7-1.6H16a5 5 0 0 0 5-5C21 5.5 17 3 12 3ZM7.5 11h.01M10 7.5h.01M14 7.5h.01',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 11v5M12 8h.01',
  more: 'M6 12h.01M12 12h.01M18 12h.01',
  chat: 'M4 5h16v11H9l-5 4V5Z',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1',
  bellOff: 'M6 8a6 6 0 0 1 9.3-5M18 9v3l2 4H7M10 20a2 2 0 0 0 4 0M3 3l18 18',
  emoji: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM8.5 10h.01M15.5 10h.01M8.5 14.5a4.5 4.5 0 0 0 7 0',
  sticker: 'M5 3h14v10l-6 8H5V3ZM15 19v-6h6',
  megaphone: 'M3 10v4l14 5V5L3 10ZM17 8a4 4 0 0 1 0 8M6 14v5h3',
  compose: 'M4 20h4L19 9l-4-4L4 16v4ZM14 6l4 4',
  checks: 'M2 13l4 4L16 7M12 16l2 2 7-8',
  volume: 'M4 9v6h4l5 4V5L8 9H4ZM17 9a4 4 0 0 1 0 6',
  arrowLeft: 'M19 12H5M11 6l-6 6 6 6',
};

type IconProps = {
  name: keyof typeof PATHS | string;
  size?: number;
  className?: string;
  style?: CSSProperties;
  filled?: boolean;
};

export function Icon({ name, size = 18, className, style, filled }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={filled ? 0 : 1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={style}
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[name] ?? PATHS.info} />
    </svg>
  );
}
