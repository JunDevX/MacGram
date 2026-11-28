import { useEffect, useMemo, useState } from 'react';
import type { AuthState, Settings } from '../types';
import { APP_BUILD, DEFAULT_API_HASH, DEFAULT_API_ID, REPO_URL } from '../constants';
import { api } from '../api';
import { Icon } from './Icons';
import { toast } from '../toast';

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
  { code: 'KZ', dial: '+7', label: 'Казахстан' },
  { code: 'BY', dial: '+375', label: 'Беларусь' },
  { code: 'UA', dial: '+380', label: 'Украина' },
  { code: 'UZ', dial: '+998', label: 'Узбекистан' },
  { code: 'AM', dial: '+374', label: 'Армения' },
  { code: 'GE', dial: '+995', label: 'Грузия' },
  { code: 'KG', dial: '+996', label: 'Кыргызстан' },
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

function lastError(state: AuthState): string | null {
  if (state.error) return state.error;
  if (state.status === 'error' && state.hint) return state.hint;
  return null;
}

export function Login({ state, settings, onLogin, onCode, onPassword, onOpenSettings }: Props) {
  const [dial, setDial] = useState(detectDial);
  const [number, setNumber] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [step, setStep] = useState<'phone' | 'code' | 'password'>('phone');
  const [confirmed, setConfirmed] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const busy = state.status === 'loading';
  const apiId = settings?.apiId || DEFAULT_API_ID;
  const apiHash = settings?.apiHash || DEFAULT_API_HASH;

  useEffect(() => {
    if (state.status === 'password') setStep('password');
    else if (state.status === 'code') setStep('code');
    else if (state.status === 'idle') setStep('phone');
  }, [state.status]);

  useEffect(() => {
    const error = lastError(state);
    if (error) toast(error, 'error', 'Не получилось продолжить вход');
  }, [state.error, state.status, state.hint]);

  const digits = useMemo(() => number.replace(/\D/g, ''), [number]);
  const phoneFull = useMemo(() => {
    const clean = digits.replace(/^0+/, '');
    const local = dial === '+7' && clean.startsWith('8') ? clean.slice(1) : clean;
    return `${dial}${local}`;
  }, [digits, dial]);

  const prettyPhone = useMemo(() => {
    const raw = digits.replace(/\D/g, '').slice(0, 12);
    if (raw.length <= 3) return raw;
    if (raw.length <= 6) return `${raw.slice(0, 3)} ${raw.slice(3)}`;
    if (raw.length <= 8) return `${raw.slice(0, 3)} ${raw.slice(3, 6)}-${raw.slice(6)}`;
    return `${raw.slice(0, 3)} ${raw.slice(3, 6)}-${raw.slice(6, 8)}-${raw.slice(8, 10)}`;
  }, [digits]);

  const submitPhone = () => {
    if (digits.length < 5) {
      toast('Введите номер телефона полностью', 'error', 'Проверьте номер');
      return;
    }
    onLogin(phoneFull, apiId, apiHash);
  };

  const submitCode = () => {
    const value = code.trim();
    if (value.length < 4) {
      toast('Код из Telegram обычно состоит из 5 цифр', 'error', 'Проверьте код');
      return;
    }
    setConfirmed(value);
    onCode(value);
  };

  const submitPassword = () => {
    if (!password) {
      toast('Введите облачный пароль', 'error', 'Проверьте пароль');
      return;
    }
    onPassword(password);
  };

  return (
    <div className="login">
      <div className="login-aurora" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>

      <div className={`login-card${busy ? ' busy' : ''}`} key={step}>
        <div className="login-brand">
          <div className="login-logo">
            <Icon name="send" size={24} filled />
          </div>
          <div>
            <h1>MacGram</h1>
            <p>Вход в Telegram</p>
          </div>
        </div>

        {step === 'phone' && (
          <div className="login-step">
            <h2>Ваш номер телефона</h2>
            <p className="login-sub">На него придёт код подтверждения. Пожалуйста, укажите номер с кодом страны.</p>

            <div className="login-pill">
              <select value={dial} onChange={(event) => setDial(event.target.value)} aria-label="Код страны">
                {COUNTRIES.map((country) => (
                  <option key={country.code} value={country.dial}>
                    {country.code} {country.dial}
                  </option>
                ))}
              </select>
              <span className="login-dash" />
              <input
                value={prettyPhone}
                onChange={(event) => setNumber(event.target.value)}
                inputMode="tel"
                autoFocus
                placeholder="999 000-00-00"
                spellCheck={false}
                disabled={busy}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') submitPhone();
                }}
              />
            </div>

            <button className="pill-btn primary wide" disabled={busy || !digits} onClick={submitPhone}>
              {busy ? <span className="spinner small" /> : <Icon name="chevronRight" size={16} />}
              {busy ? 'Отправляем код…' : 'Продолжить'}
            </button>
          </div>
        )}

        {step === 'code' && (
          <div className="login-step">
            <h2>Введите код</h2>
            <p className="login-sub">
              Мы отправили код в Telegram и по SMS на номер <b>{prettyPhone || phoneFull}</b>.
            </p>

            <div className="login-pill">
              <input
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                inputMode="numeric"
                autoFocus
                placeholder="00000"
                className="login-code-input"
                disabled={busy}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && code !== confirmed) submitCode();
                }}
              />
            </div>

            <button
              className="pill-btn primary wide"
              disabled={busy || !code || code === confirmed}
              onClick={submitCode}
            >
              {busy ? <span className="spinner small" /> : <Icon name="check" size={16} />}
              {busy ? 'Проверяем…' : 'Войти'}
            </button>
            <button className="login-back" onClick={() => setStep('phone')} disabled={busy}>
              Изменить номер
            </button>
          </div>
        )}

        {step === 'password' && (
          <div className="login-step">
            <h2>Облачный пароль</h2>
            <p className="login-sub">
              {state.hint ?? 'На этом аккаунте включена двухэтапная проверка. Введите пароль, который вы задали.'}
            </p>

            <div className="login-pill">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoFocus
                placeholder="Пароль"
                disabled={busy}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') submitPassword();
                }}
              />
              <button
                type="button"
                className="login-eye"
                onClick={() => setShowPassword((value) => !value)}
                aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
              >
                <Icon name={showPassword ? 'eyeOff' : 'eye'} size={16} />
              </button>
            </div>

            <button className="pill-btn primary wide" disabled={busy || !password} onClick={submitPassword}>
              {busy ? <span className="spinner small" /> : <Icon name="key" size={16} />}
              {busy ? 'Проверяем…' : 'Продолжить'}
            </button>
          </div>
        )}

        <button className="login-settings" onClick={onOpenSettings} disabled={busy}>
          <Icon name="sliders" size={13} /> Параметры подключения
        </button>

        <p className="login-footer">
          build: {APP_BUILD} ·{' '}
          <a
            href="#"
            onClick={(event) => {
              event.preventDefault();
              void api.app.openExternal(REPO_URL);
            }}
          >
            GitHub
          </a>
        </p>
      </div>
    </div>
  );
}
