import type { UpdateInfo } from '../types';
import { api } from '../api';
import { Icon } from './Icons';

type Props = {
  info: UpdateInfo;
  progress: number | null;
  downloading: boolean;
  onInstall: () => void;
  onDismiss: () => void;
};

export function UpdateBanner({ info, progress, downloading, onInstall, onDismiss }: Props) {
  return (
    <div className="update-banner">
      <div className="update-head">
        <span className="update-spark">✦</span>
        <strong>Обновление клиент!</strong>
        <button className="round-btn ghost tiny" onClick={onDismiss} aria-label="Скрыть">
          <Icon name="close" size={11} />
        </button>
      </div>
      <p>
        Проект был обновлён до новой версии <b>v{info.version}</b>
      </p>
      {downloading && (
        <div className="progress-track">
          <span style={{ width: `${progress ?? 0}%` }} />
        </div>
      )}
      <div className="update-actions">
        <button className="pill-btn primary" onClick={onInstall} disabled={downloading}>
          {downloading ? `Загрузка ${progress ?? 0}%` : 'Обновить'}
        </button>
        {info.htmlUrl && (
          <button
            className="pill-btn soft"
            onClick={() => api.app.openExternal(info.htmlUrl as string)}
            title="Открыть страницу релиза"
          >
            Релиз
          </button>
        )}
      </div>
    </div>
  );
}
