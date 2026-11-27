import { useState } from 'react';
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

export function Login({ state, settings, onLogin, onCode, onPassword, onOpenSettings }: Props) {
  const [phone, setPhone] = useState('+7');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [advanced, setAdvanced] = useState(false);
  const [apiId, setApiId] = useState(String(settings?.apiId || DEFAULT_API_ID));
  const [apiHash, setApiHash] = useState(settings?.apiHash || DEFAULT_API_HASH);

  const busy = state.status === 'loading';

  return (
    <div className="login">
      <div className="login-glow one" />
      <div className="login-glow two" />

      <div className="login-card">
        <div className="login-logo">
          <Icon name="send" size={24} filled />
        </div>
        <h1>MacGram</h1>
        <p className="login-sub">Telegram в стиле macOS</p>

        {(state.status === 'idle' || state.status === 'error') && (
          <form
            className="login-form"
            onSubmit={(event) => {
              event.preventDefault();
              onLogin(phone, Number(apiId) || DEFAULT_API_ID, apiHash || DEFAULT_API_HASH);
            }}
          >
            <label className="field">
              <span>Номер телефона</span>
              <input
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                inputMode="tel"
                autoFocus
                placeholder="+7 999 000-00-00"
                spellCheck={false}
              />
            </label>

            <button
              type="submit"
              className="pill-btn primary wide"
              disabled={busy || phone.replace(/\D/g, '').length < 6}
            >
              {busy ? 'Подключаемся…' : 'Продолжить'}
            </button>

            <button type="button" className="link-btn" onClick={() => setAdvanced((value) => !value)}>
              {advanced ? 'Скрыть дополнительные параметры' : 'Дополнительные параметры'}
            </button>

            {advanced && (
              <div className="advanced">
                <div className="field-row">
                  <label className="field">
                    <span>API ID</span>
                    <input value={apiId} onChange={(event) => setApiId(event.target.value)} inputMode="numeric" />
                  </label>
                  <label className="field">
                    <span>API Hash</span>
                    <input value={apiHash} onChange={(event) => setApiHash(event.target.value)} spellCheck={false} />
                  </label>
                </div>
                <button type="button" className="link-btn" onClick={onOpenSettings}>
                  Настроить прокси
                </button>
                <p className="hint">
                  Свои api_id и api_hash можно получить на my.telegram.org. Прокси SOCKS5 настраивается в разделе «Сеть».
                </p>
              </div>
            )}
          </form>
        )}

        {state.status === 'code' && (
          <form
            className="login-form"
            onSubmit={(event) => {
              event.preventDefault();
              onCode(code);
            }}
          >
            <p className="login-hint">
              Код отправлен{state.hint ? ` на ${state.hint}` : ''}. Введите его ниже.
            </p>
            <label className="field">
              <span>Код подтверждения</span>
              <input
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                inputMode="numeric"
                autoFocus
                placeholder="00000"
                className="code-input"
              />
            </label>
            <button type="submit" className="pill-btn primary wide" disabled={code.length < 4}>
              Войти
            </button>
          </form>
        )}

        {state.status === 'password' && (
          <form
            className="login-form"
            onSubmit={(event) => {
              event.preventDefault();
              onPassword(password);
            }}
          >
            <p className="login-hint">Аккаунт защищён облачным паролем.</p>
            <label className="field">
              <span>Пароль</span>
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoFocus
                placeholder="••••••••"
              />
            </label>
            <button type="submit" className="pill-btn primary wide" disabled={!password}>
              Подтвердить
            </button>
          </form>
        )}

        {state.status === 'loading' && (
          <div className="login-busy">
            <span className="spinner" />
            <p>Подключаемся к Telegram…</p>
          </div>
        )}

        {state.error && state.status !== 'loading' && <div className="login-error">{state.error}</div>}

        <footer className="login-footer">
          <span>build: {APP_BUILD}</span>
          <button className="link-btn" onClick={() => api.app.openExternal(REPO_URL)}>
            <Icon name="github" size={13} /> GitHub
          </button>
        </footer>
      </div>
    </div>
  );
}
