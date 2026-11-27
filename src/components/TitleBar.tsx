import { api } from '../api';
import { Icon } from './Icons';

type Props = {
  build: string;
  onSettings: () => void;
  settingsOpen: boolean;
};

export function TitleBar({ build, onSettings, settingsOpen }: Props) {
  return (
    <header className="titlebar" data-tauri-drag-region>
      <div className="traffic">
        <button className="light close" onClick={() => api.win.close()} aria-label="Закрыть">
          <Icon name="close" size={8} />
        </button>
        <button className="light min" onClick={() => api.win.minimize()} aria-label="Свернуть">
          <Icon name="minimize" size={8} />
        </button>
        <button className="light max" onClick={() => api.win.toggleMaximize()} aria-label="Развернуть">
          <Icon name="maximize" size={8} />
        </button>
      </div>
      <div className="titlebar-title" data-tauri-drag-region>
        MacGram
      </div>
      <div className="titlebar-tools">
        <span className="titlebar-build">build: {build}</span>
        <button
          className={`round-btn ghost${settingsOpen ? ' active' : ''}`}
          onClick={onSettings}
          aria-label="Настройки"
          title="Настройки"
        >
          <Icon name="sliders" size={16} />
        </button>
      </div>
    </header>
  );
}
