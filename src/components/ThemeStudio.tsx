import { useMemo, useState } from 'react';
import type { Settings as SettingsModel } from '../types';
import { api } from '../api';
import { serializeTheme } from '../theme';
import { toast } from '../toast';
import { Icon } from './Icons';

type Props = {
  settings: SettingsModel;
  onApply: (name: string, colors: Record<string, string>) => void;
  onClose: () => void;
};

type FieldKey =
  | 'windowBg'
  | 'sideBarBg'
  | 'windowFg'
  | 'windowSubTextFg'
  | 'windowBgr'
  | 'windowActiveTextFg'
  | 'msgInBg'
  | 'msgInFg'
  | 'msgOutBg'
  | 'msgOutFg'
  | 'chatBg'
  | 'msgComposeBg';

const BASE_FIELDS: Array<{ key: FieldKey; label: string; hint: string }> = [
  { key: 'windowBg', label: 'Фон окна', hint: 'Общий фон приложения' },
  { key: 'sideBarBg', label: 'Сайдбар', hint: 'Список чатов' },
  { key: 'chatBg', label: 'Фон чата', hint: 'Поле сообщений' },
  { key: 'msgInBg', label: 'Входящие', hint: 'Пузырь собеседника' },
  { key: 'msgOutBg', label: 'Исходящие', hint: 'Ваш пузырь' },
  { key: 'msgComposeBg', label: 'Поле ввода', hint: 'Панель сообщения' },
  { key: 'windowFg', label: 'Текст', hint: 'Основной текст' },
  { key: 'windowSubTextFg', label: 'Вторичный текст', hint: 'Подписи и время' },
  { key: 'windowBgr', label: 'Границы', hint: 'Разделители' },
  { key: 'msgInFg', label: 'Текст входящих', hint: 'Цвет текста сообщений собеседника' },
  { key: 'msgOutFg', label: 'Текст исходящих', hint: 'Цвет текста ваших сообщений' },
  { key: 'windowActiveTextFg', label: 'Акцент', hint: 'Ссылки и активные элементы' },
];

type Preset = {
  id: string;
  label: string;
  swatch: string[];
  colors: Record<FieldKey, string>;
};

const PRESETS: Preset[] = [
  {
    id: 'night',
    label: 'Ночная',
    swatch: ['#0f1216', '#1b2027', '#2a3139'],
    colors: {
      windowBg: '#0f1216',
      sideBarBg: '#151a20',
      windowFg: '#e9eef5',
      windowSubTextFg: '#8b98a8',
      windowBgr: '#222932',
      windowActiveTextFg: '#6ec36e',
      msgInBg: '#1d232b',
      msgInFg: '#e9eef5',
      msgOutBg: '#234a2d',
      msgOutFg: '#eafbe7',
      chatBg: '#11161b',
      msgComposeBg: '#151a20',
    },
  },
  {
    id: 'ocean',
    label: 'Океан',
    swatch: ['#0b1a2b', '#12304a', '#1d5075'],
    colors: {
      windowBg: '#0b1a2b',
      sideBarBg: '#0f2438',
      windowFg: '#e6f2ff',
      windowSubTextFg: '#7fa3c4',
      windowBgr: '#1a3a55',
      windowActiveTextFg: '#5ab6ff',
      msgInBg: '#143049',
      msgInFg: '#e6f2ff',
      msgOutBg: '#1f5f8a',
      msgOutFg: '#ffffff',
      chatBg: '#0d2033',
      msgComposeBg: '#0f2438',
    },
  },
  {
    id: 'daylight',
    label: 'Дневная',
    swatch: ['#ffffff', '#f2f5f9', '#e2e8f0'],
    colors: {
      windowBg: '#ffffff',
      sideBarBg: '#f3f6fa',
      windowFg: '#15202b',
      windowSubTextFg: '#6c7a8a',
      windowBgr: '#e3e9f1',
      windowActiveTextFg: '#2b8ce6',
      msgInBg: '#ffffff',
      msgInFg: '#15202b',
      msgOutBg: '#dff1ff',
      msgOutFg: '#0f2233',
      chatBg: '#eef3f8',
      msgComposeBg: '#ffffff',
    },
  },
  {
    id: 'sakura',
    label: 'Сакура',
    swatch: ['#fdf4f8', '#ffe3ef', '#f4b9d2'],
    colors: {
      windowBg: '#fdf4f8',
      sideBarBg: '#fbe9f1',
      windowFg: '#3a1f2c',
      windowSubTextFg: '#9a7484',
      windowBgr: '#f1d6e2',
      windowActiveTextFg: '#e13c8b',
      msgInBg: '#ffffff',
      msgInFg: '#3a1f2c',
      msgOutBg: '#ffd9e7',
      msgOutFg: '#3a0f22',
      chatBg: '#f7e6ee',
      msgComposeBg: '#ffffff',
    },
  },
];

export function ThemeStudio({ settings, onApply, onClose }: Props) {
  const existing = settings.telegramTheme?.colors as Record<string, string> | undefined;
  const [preset, setPreset] = useState<string>('custom');
  const [name, setName] = useState(settings.telegramTheme?.name ?? 'Моя тема MacGram');
  const [colors, setColors] = useState<Record<FieldKey, string>>(() => {
    const base = { ...PRESETS[0].colors };
    for (const field of BASE_FIELDS) {
      const value = existing?.[field.key];
      if (value) base[field.key] = value.startsWith('#') ? value : `#${value}`;
    }
    return base;
  });

  const asTheme = useMemo(
    () => ({
      name: name.trim() || 'Моя тема',
      colors: Object.fromEntries(
        BASE_FIELDS.map((field) => [field.key, colors[field.key].replace('#', '').toUpperCase()]),
      ),
    }),
    [colors, name],
  );

  const applyPreset = (item: Preset) => {
    setPreset(item.id);
    setColors({ ...item.colors });
  };

  const download = () => {
    const blob = new Blob([serializeTheme(asTheme)], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${asTheme.name.replace(/[^\w\u0400-\u04FF\- ]+/g, '').trim() || 'macgram-theme'}.attheme`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast('Файл темы скачан. Его можно импортировать в Telegram.', 'success', 'Готово');
  };

  const copyLink = async () => {
    const encoded = btoa(unescape(encodeURIComponent(serializeTheme(asTheme))));
    const link = `tg://theme/${encoded}`;
    try {
      await navigator.clipboard.writeText(link);
      toast('Ссылка tg://theme/… скопирована', 'success');
    } catch {
      toast('Не удалось скопировать ссылку', 'error');
    }
  };

  return (
    <section className="theme-studio">
      <header className="settings-header">
        <button className="round-btn ghost" onClick={onClose} aria-label="Назад">
          <Icon name="chevronLeft" size={17} />
        </button>
        <h2>Конструктор темы</h2>
        <div className="studio-actions">
          <button className="pill-btn soft" onClick={copyLink}>
            <Icon name="link" size={14} /> Ссылка
          </button>
          <button className="pill-btn soft" onClick={() => api.app.openExternal('https://github.com/JunDevX/MacGram')}>
            <Icon name="github" size={14} /> GitHub
          </button>
        </div>
      </header>

      <div className="studio-body">
        <div className="studio-preview-wrap">
          <div
            className="studio-preview"
            style={{
              background: colors.windowBg,
              borderColor: colors.windowBgr,
              color: colors.windowFg,
            }}
          >
            <div className="sp-side" style={{ background: colors.sideBarBg }}>
              <div className="sp-search" style={{ background: colors.windowBg, color: colors.windowSubTextFg }}>
                Поиск
              </div>
              <div className="sp-row active" style={{ background: colors.msgOutBg }}>
                <span className="sp-avatar" />
                <span className="sp-lines">
                  <b>Код Дорова</b>
                  <small style={{ color: colors.windowSubTextFg }}>Компании на kod.ru</small>
                </span>
              </div>
              <div className="sp-row">
                <span className="sp-avatar" style={{ background: colors.windowActiveTextFg }} />
                <span className="sp-lines">
                  <b>Telegram</b>
                  <small style={{ color: colors.windowSubTextFg }}>Ваш код: 00000</small>
                </span>
              </div>
            </div>
            <div className="sp-main" style={{ background: colors.chatBg }}>
              <div className="sp-bubble in" style={{ background: colors.msgInBg, color: colors.msgInFg }}>
                Привет! Как тебе новая тема? <span style={{ color: colors.windowSubTextFg }}>10:04</span>
              </div>
              <div className="sp-bubble out" style={{ background: colors.msgOutBg, color: colors.msgOutFg }}>
                Отличная тема <a style={{ color: colors.windowActiveTextFg }}>t.me/macgram</a>
              </div>
              <div className="sp-compose" style={{ background: colors.msgComposeBg, color: colors.windowSubTextFg }}>
                Написать сообщение…
              </div>
            </div>
          </div>
        </div>

        <div className="studio-panel">
          <label className="field">
            <span>Название темы</span>
            <input value={name} onChange={(event) => setName(event.target.value)} maxLength={40} />
          </label>

          <div className="studio-presets">
            {PRESETS.map((item) => (
              <button
                key={item.id}
                className={`preset${preset === item.id ? ' active' : ''}`}
                onClick={() => applyPreset(item)}
                title={item.label}
              >
                <span className="preset-swatches">
                  {item.swatch.map((color) => (
                    <i key={color} style={{ background: color }} />
                  ))}
                </span>
                <span>{item.label}</span>
              </button>
            ))}
            <button className={`preset${preset === 'custom' ? ' active' : ''}`} onClick={() => setPreset('custom')}>
              <span className="preset-swatches">
                {BASE_FIELDS.slice(0, 3).map((field) => (
                  <i key={field.key} style={{ background: colors[field.key] }} />
                ))}
              </span>
              <span>Своя</span>
            </button>
          </div>

          <div className="studio-fields">
            {BASE_FIELDS.map((field) => (
              <label className="studio-field" key={field.key}>
                <input
                  type="color"
                  value={colors[field.key]}
                  onChange={(event) => {
                    setColors({ ...colors, [field.key]: event.target.value });
                    setPreset('custom');
                  }}
                />
                <span className="studio-field-text">
                  <b>{field.label}</b>
                  <small>{field.hint}</small>
                </span>
                <span className="studio-field-value">{colors[field.key].toUpperCase()}</span>
              </label>
            ))}
          </div>

          <div className="studio-footer">
            <button
              className="pill-btn primary"
              onClick={() => {
                onApply(asTheme.name, asTheme.colors);
                toast(`Тема «${asTheme.name}» применена`, 'success');
              }}
            >
              <Icon name="check" size={15} /> Применить
            </button>
            <button className="pill-btn soft" onClick={download}>
              <Icon name="download" size={15} /> Скачать .attheme
            </button>
          </div>
          <p className="hint">
            Файл .attheme открывается в официальном Telegram: Настройки → Оформление → Импорт темы.
          </p>
        </div>
      </div>
    </section>
  );
}
