import { useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock, ShieldCheck, X } from 'lucide-react';

export interface AuthStatus {
  requirePin: boolean;
  hasPin: boolean;
  authenticated: boolean;
  isCloud: boolean;
  envPinLocked: boolean;
}

interface PinGateProps {
  status: AuthStatus;
  onAuthenticated: () => void;
}

export function PinGate({ status, onAuthenticated }: PinGateProps) {
  const isSetup = !status.hasPin;
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const clean = pin.trim();
    if (clean.length < 4) {
      setError('Введи минимум 4 символа (цифры или буквы).');
      return;
    }
    if (isSetup && clean !== confirmPin.trim()) {
      setError('PIN-коды не совпадают.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = isSetup ? '/api/auth/setup' : '/api/auth/login';
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: clean }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        setError(data.message || 'Не удалось выполнить вход.');
        return;
      }
      onAuthenticated();
    } catch {
      setError('Нет соединения с сервером. Проверь интернет и попробуй снова.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="pin-gate-shell">
      <div className="pin-gate-card">
        <div className="pin-gate-brand">
          <div className="brand-mark">1С</div>
          <div>
            <div className="brand-title">1С:E-Com Academy</div>
            <div className="brand-sub">Облачный доступ с любого устройства</div>
          </div>
        </div>

        <div className="pin-gate-badge">
          {isSetup ? <ShieldCheck size={15} /> : <Lock size={15} />}
          {isSetup ? 'Первый запуск · Настройка защиты' : 'Личная учебная среда защищена PIN'}
        </div>

        <h1>{isSetup ? 'Придумай PIN-код доступа' : 'Введи PIN-код'}</h1>
        <p className="muted-text" style={{ marginBottom: 18 }}>
          {isSetup
            ? 'Защитит твой прогресс, заметки и тренажёры на публичной ссылке Amvera. На каждом новом телефоне или ПК нужно ввести его один раз (вход запоминается на 90 дней).'
            : 'После входа устройство запомнится на 90 дней, а весь прогресс будет синхронизироваться автоматически.'}
        </p>

        <form onSubmit={handleSubmit} className="pin-form">
          <div className="pin-input-wrap">
            <input
              type={showPin ? 'text' : 'password'}
              className="text-input pin-input"
              placeholder={isSetup ? 'Новый PIN или пароль (от 4 символов)' : 'Твой PIN-код'}
              autoComplete={isSetup ? 'new-password' : 'current-password'}
              autoFocus
              value={pin}
              onChange={(e) => setPin(e.target.value)}
            />
            <button
              type="button"
              className="btn-icon pin-eye-btn"
              onClick={() => setShowPin((s) => !s)}
              aria-label="Показать или скрыть PIN"
            >
              {showPin ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>

          {isSetup && (
            <input
              type={showPin ? 'text' : 'password'}
              className="text-input pin-input"
              placeholder="Повтори PIN-код"
              autoComplete="new-password"
              value={confirmPin}
              onChange={(e) => setConfirmPin(e.target.value)}
            />
          )}

          {error && <div className="error-box" style={{ margin: 0 }}>{error}</div>}

          <button
            type="submit"
            className="btn btn-primary btn-full"
            disabled={submitting}
            style={{ minHeight: 44 }}
          >
            <KeyRound size={16} />
            {submitting
              ? 'Проверяю...'
              : isSetup
                ? 'Сохранить PIN и начать обучение'
                : 'Войти в академию'}
          </button>
        </form>

        {!isSetup && (
          <p className="pin-gate-footnote">
            Забыл PIN? Укажи новый в переменной окружения <code>APP_PIN</code> в панели Amvera и перезапусти проект.
          </p>
        )}
      </div>
    </div>
  );
}

interface ChangePinModalProps {
  isOpen: boolean;
  envPinLocked: boolean;
  onClose: () => void;
  onLogout: () => void;
}

export function SecurityModal({ isOpen, envPinLocked, onClose, onLogout }: ChangePinModalProps) {
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  if (!isOpen) return null;

  const handleChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    setErr('');
    if (newPin.trim().length < 4) {
      setErr('Новый PIN должен быть не короче 4 символов.');
      return;
    }
    setBusy(true);
    try {
      const resp = await fetch('/api/auth/change-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPin, newPin }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        setErr(data.message || 'Ошибка смены PIN.');
      } else {
        setMsg('PIN-код обновлён! Старые сессии на других устройствах сброшены.');
        setCurrentPin('');
        setNewPin('');
      }
    } catch {
      setErr('Ошибка сети.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>
            <Lock size={18} /> Безопасность и доступ
          </h3>
          <button type="button" className="btn-icon" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        {envPinLocked ? (
          <p className="muted-text" style={{ marginBottom: 14 }}>
            PIN-код задан через переменную окружения <code>APP_PIN</code> в Amvera. Чтобы изменить его, обнови <code>APP_PIN</code> в настройках проекта Amvera.
          </p>
        ) : (
          <form onSubmit={handleChange} className="pin-form" style={{ marginBottom: 16 }}>
            <input
              type="password"
              className="text-input"
              placeholder="Текущий PIN-код"
              value={currentPin}
              onChange={(e) => setCurrentPin(e.target.value)}
            />
            <input
              type="password"
              className="text-input"
              placeholder="Новый PIN-код (от 4 символов)"
              value={newPin}
              onChange={(e) => setNewPin(e.target.value)}
            />
            {err && <div className="error-box" style={{ margin: 0 }}>{err}</div>}
            {msg && <div className="check-banner check-pass" style={{ margin: 0 }}>{msg}</div>}
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? 'Сохраняю...' : 'Сменить PIN-код'}
            </button>
          </form>
        )}

        <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span className="muted-text">Выйти на этом устройстве</span>
          <button type="button" className="btn btn-sm btn-danger-ghost" onClick={onLogout}>
            Выйти
          </button>
        </div>
      </div>
    </div>
  );
}
