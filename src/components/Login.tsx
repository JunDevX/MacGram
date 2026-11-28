import { useEffect, useMemo, useState } from 'react';
import type { AuthState, Settings } from '../types';
import { APP_BUILD, DEFAULT_API_HASH, DEFAULT_API_ID, REPO_URL } from '../constants';
import { api } from '../api';
import { Icon } from './Icons';

type Props = {
  state: AuthState;
  settings: Settings | null;
  onLogin: (phone: string, apiId: number, apiHash: string) => void;
  onCode: (code: string) => void;
  onPassword: (password: string) => void;
  onOpenSettings: () => void;
};

const COUNTRIES = [
  { code: 'RU', dial: '+7', label: 'Россия' },
  { code: 'UA', dial: '+380', label: 'Украина' },
  { code: 'KZ', dial: '+7', label: 'Казахстан' },
  { code: 'BY', dial: '+375', label: 'Беларусь' },
  { code: 'US', dial: '+1', label: 'США' },
  { code: 'DE', dial: '+49', label: 'Германия' },
  { code: 'GB', dial: '+44', label: 'Великобритания' },
  { code: 'FR', dial: '+33', label: 'Франция' },
];

function detectDial(): string {
  const language = (navigator.language || 'ru-RU').toLowerCase();
  const region = language.split('-')[1] ?? '';
  const match = COUNTRIES.find((country) => country.code.toLowerCase() === region);
  if (match) return match.dial;
  if (language.startsWith('ru')) return '+7';
  if (language.startsWith('uk')) return '+380';
  return '+7';
}

export function Login({ state, settings, onLogin, onCode, onPassword, onOpenSettings }: Props) {
  const [dial, setDial] = useState(detectDial);
  const [number, setNumber] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [step, setStep] = useState<'phone' | 'code' | 'password'>('phone');
  const [warning, setWarning] = useState(false);

  const apiId = settings?.apiId || DEFAULT_API_ID;
  const apiHash = settings?.apiHash || DEFAULT_API_HASH;

  useEffect(() => {
    if (state.status === 'password') setStep('password');
    else if (state.status === 'code') setStep('code');
  }, [state.status]);

  const digits = useMemo(() => number.replace(/\D/g, ''), [number]);

  const submitPhone = () => {
    if (!digits) return;
    onLogin(`${dial}${digits}`, apiId, apiHash);
    setStep('code');
  };

  return (
    <div className="login login-solid">
      <div className="login-card login-flat">
        <div className="login-logo">
          <Icon name="send" size={26} filled />
        </div>

        {step === 'phone' && (
          <>
            <h1>Вход в MacGram</h1>
            <p className="login-sub">Введите номер телефона</p>

            <div className="login-pill">
              <select value={dial} onChange={(event) => setDial(event.target.value)} aria-label="Код страны">
                {COUNTRIES.map((country) => (
                  <option key={country.code} value={country.dial}>
                    {country.code} {country.dial}
                  </option>
                ))}
              </select>
              <span className="login-dash">—</span>
              <input
                value={number}
                onChange={(event) => setNumber(event.target.value.replace(/[^\d\s()-]/g, ''))}
                inputMode="tel"
                autoFocus
                placeholder="999 000-00-00"
                spellCheck={false}
              />
            </div>

            <button className="pill-btn primary wide" disabled={!digits} onClick={submitPhone}>
              Продолжить
            </button>
          </>
        )}

        {step === 'code' && (
          <>
            <h1>Введите код для входа</h1>
            <p className="login-sub">Код пришёл в Telegram на {dial} {number}</p>

            <div className="login-pill">
              <input
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
                inputMode="numeric"
                autoFocus
                placeholder="00000"
                className="login-code-input"
              />
            </div>

            {state.error && <p className="login-error">{state.error}</p>}

            <button
              className="pill-btn primary wide"
              disabled={!code}
              onClick={() => setWarning(true)}
            >
              Продолжить
            </button>
            <button className="login-back" onClick={() => setStep('phone')}>
              Изменить номер
            </button>
          </>
        )}

        {step === 'password' && (
          <>
            <h1>Облачный пароль</h1>
            <p className="login-sub">{state.hint ?? 'Введите пароль двухфакторной защиты'}</p>

            <div className="login-pill">
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoFocus
                placeholder="Пароль"
              />
            </div>

            {state.error && <p className="login-error">{state.error}</p>}

            <button
              className="pill-btn primary wide"
              disabled={!password}
              onClick={() => onPassword(password)}
            >
              Продолжить
            </button>
          </>
        )}

        <button className="login-settings" onClick={onOpenSettings}>
          <Icon name="sliders" size={13} /> Параметры подключения
        </button>

        <p className="login-footer">
          build: {APP_BUILD} ·{' '}
          <a href="#" onClick={(event) => { event.preventDefault(); void api.app.openExternal(REPO_URL); }}>
            GitHub
          </a>
        </p>
      </div>

      {warning && (
        <div className="login-modal">
          <div className="login-modal-card">
            <h2>Внимание!</h2>
            <p>
              На данный момент приложение работает в NIGHTLY режиме, то есть не полное публичное
              уведомление, и мы не гарантируем на данном этапе полную конфиденциальность ваших
              данных (сейчас она зависит от официальных серверов Telegram). Поэтому не
              рекомендуем вести важные переписки, чтобы не стать пострадавшим в случае взлома.
              Если вы нажмёте «Продолжить», вся ответственность лежит только на вас.
            </p>
            <div className="login-modal-actions">
              <button className="pill-btn soft" onClick={() => setWarning(false)}>
                Отмена
              </button>
              <button
                className="pill-btn primary"
                onClick={() => {
                  setWarning(false);
                  onCode(code);
                }}
              >
                Продолжить
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
