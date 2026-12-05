import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { StoryEntry, StoryPeer } from '../types';
import { api, formatTime } from '../api';
import { Avatar } from './Avatar';
import { Icon } from './Icons';

type Props = {
  peers: StoryPeer[];
  startPeerId: string;
  onClose: () => void;
};

const PHOTO_DURATION = 5000;

export function StoryViewer({ peers, startPeerId, onClose }: Props) {
  const start = useMemo(() => {
    const index = peers.findIndex((peer) => peer.peerId === startPeerId);
    return index < 0 ? 0 : index;
  }, [peers, startPeerId]);

  const [peerIndex, setPeerIndex] = useState(start);
  const [entries, setEntries] = useState<StoryEntry[] | null>(null);
  const [entryIndex, setEntryIndex] = useState(0);
  const [media, setMedia] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState(0);
  const video = useRef<HTMLVideoElement>(null);

  const peer = peers[peerIndex];
  const entry = entries?.[entryIndex];

  useEffect(() => {
    if (!peer) return;
    let alive = true;
    setEntries(null);
    setEntryIndex(0);
    setLoading(true);
    api.stories
      .list(peer.peerId)
      .then((list) => {
        if (!alive) return;
        setEntries(list);
        setLoading(false);
      })
      .catch(() => {
        if (!alive) return;
        setEntries([]);
        setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [peer?.peerId]);

  const goNextPeer = useCallback(() => {
    if (peerIndex + 1 < peers.length) {
      setPeerIndex(peerIndex + 1);
    } else {
      onClose();
    }
  }, [peerIndex, peers.length, onClose]);

  const goPrevPeer = useCallback(() => {
    if (peerIndex > 0) setPeerIndex(peerIndex - 1);
  }, [peerIndex]);

  const goNext = useCallback(() => {
    if (!entries) return;
    if (entryIndex + 1 < entries.length) setEntryIndex(entryIndex + 1);
    else goNextPeer();
  }, [entries, entryIndex, goNextPeer]);

  const goPrev = useCallback(() => {
    if (!entries) return;
    if (entryIndex > 0) setEntryIndex(entryIndex - 1);
    else goPrevPeer();
  }, [entries, entryIndex, goPrevPeer]);

  useEffect(() => {
    if (!peer || !entry) {
      setMedia(null);
      return;
    }
    let alive = true;
    setMedia(null);
    api.stories
      .media(peer.peerId, entry.id)
      .then((path) => {
        if (alive && path) setMedia(api.media.src(path));
      })
      .catch(() => undefined);
    api.stories.read(peer.peerId, entry.id).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [peer?.peerId, entry?.id]);

  useEffect(() => {
    if (!entry || entry.kind === 'video') return;
    setProgress(0);
    const started = Date.now();
    const timer = window.setInterval(() => {
      const value = Math.min(1, (Date.now() - started) / PHOTO_DURATION);
      setProgress(value);
      if (value >= 1) {
        window.clearInterval(timer);
        goNext();
      }
    }, 60);
    return () => window.clearInterval(timer);
  }, [entry?.id, entry?.kind, goNext]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key === 'ArrowRight') goNext();
      if (event.key === 'ArrowLeft') goPrev();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goNext, goPrev, onClose]);

  if (!peer) return null;

  return createPortal(
    <div className="story-viewer" onClick={onClose}>
      <div className="story-stage" onClick={(event) => event.stopPropagation()}>
        <div className="story-bars">
          {(entries ?? []).map((item, index) => (
            <span
              key={item.id}
              className={index < entryIndex ? 'done' : index === entryIndex ? 'active' : ''}
            >
              {index === entryIndex && (
                <i style={{ transform: `scaleX(${entry?.kind === 'video' ? progress : progress})` }} />
              )}
            </span>
          ))}
        </div>

        <header className="story-viewer-head">
          <Avatar peerId={peer.peerId} title={peer.title} size={34} />
          <div className="story-viewer-meta">
            <b>{peer.title}</b>
            <small>{entry ? formatTime(entry.date) : 'История'}</small>
          </div>
          <button className="round-btn ghost on-dark" onClick={onClose} aria-label="Закрыть">
            <Icon name="close" size={16} />
          </button>
        </header>

        <div className="story-viewer-body">
          {loading && (
            <div className="story-loading">
              <span className="spinner" />
            </div>
          )}
          {!loading && !entry && (
            <div className="story-empty">
              <Icon name="image" size={38} />
              <p>У этого контакта пока нет историй</p>
            </div>
          )}
          {entry && !media && (
            <div className="story-loading">
              <span className="spinner" />
            </div>
          )}
          {entry && media && entry.kind === 'video' && (
            <video
              ref={video}
              src={media}
              className="story-video"
              autoPlay
              playsInline
              controls
              onTimeUpdate={(event) => {
                const element = event.currentTarget;
                if (element.duration) setProgress(element.currentTime / element.duration);
              }}
              onEnded={goNext}
            />
          )}
          {entry && media && entry.kind !== 'video' && (
            <img className="story-image" src={media} alt="" draggable={false} />
          )}
          {entry?.caption && <div className="story-caption">{entry.caption}</div>}
        </div>

        <button className="story-nav prev" onClick={goPrev} aria-label="Предыдущая история">
          <Icon name="chevronLeft" size={20} />
        </button>
        <button className="story-nav next" onClick={goNext} aria-label="Следующая история">
          <Icon name="chevronRight" size={20} />
        </button>
      </div>
    </div>,
    document.body,
  );
}
