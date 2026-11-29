import { api } from '../api';
import { Icon } from './Icons';

export function WindowStrip() {
  return (
    <div className="window-strip" data-tauri-drag-region>
      <div className="traffic" data-tauri-drag-region>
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
    </div>
  );
}
