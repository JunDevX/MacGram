import { useEffect, useState } from 'react';
import type { BotButton, MessageItem } from '../types';
import { api } from '../api';
import { Icon } from './Icons';
import { LottieFile } from './MessageList';

function giftColor(value?: number | null): string | null {
  if (typeof value !== 'number') return null;
  return `#${(value >>> 0).toString(16).padStart(6, '0').slice(-6)}`;
}

export function GiftCard({ peerId, message }: { peerId: string; message: MessageItem }) {
  const gift = message.gift;
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!gift?.hasSticker) return;
    let alive = true;
    api.gifts
      .media(peerId, message.id)
      .then((path) => {
        if (alive && path) setUrl(api.media.src(path));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [peerId, message.id, gift?.hasSticker]);

  if (!gift) return null;

  const center = giftColor(gift.centerColor);
  const edge = giftColor(gift.edgeColor);
  const ink = giftColor(gift.textColor);
  const background = center && edge ? `linear-gradient(135deg, ${center}, ${edge})` : undefined;

  return (
    <div
      className={`gift-card${gift.unique ? ' unique' : ''}`}
      style={{ background, color: ink ?? undefined }}
    >
      <div className="gift-art">
        {url ? <LottieFile url={url} autoplay /> : <Icon name="gift" size={26} />}
      </div>
      <div className="gift-body">
        <b>{gift.title}</b>
        {gift.subtitle && <small>{gift.subtitle}</small>}
        <div className="gift-badges">
          {gift.unique && <span className="gift-badge unique">Уникальный</span>}
          {gift.upgraded && !gift.unique && <span className="gift-badge">улучшен</span>}
          {gift.limited && <span className="gift-badge">лимитированный</span>}
          {typeof gift.number === 'number' && <span className="gift-badge">#{gift.number}</span>}
          {gift.rarity && <span className="gift-badge rarity">{gift.rarity}</span>}
          {gift.model && <span className="gift-badge">{gift.model}</span>}
          {gift.backdrop && <span className="gift-badge">{gift.backdrop}</span>}
          {typeof gift.stars === 'number' && gift.stars > 0 && (
            <span className="gift-badge">
              <Icon name="star" size={10} /> {gift.stars}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

export function BotKeyboard({
  rows,
  onPress,
}: {
  rows: BotButton[][];
  onPress: (button: BotButton) => void;
}) {
  if (!rows.length) return null;
  return (
    <div className="bot-keyboard">
      {rows.map((row, index) => (
        <div className="bot-keyboard-row" key={index}>
          {row.map((button, buttonIndex) => (
            <button className="bot-keyboard-btn" key={buttonIndex} onClick={() => onPress(button)}>
              {button.text}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}
