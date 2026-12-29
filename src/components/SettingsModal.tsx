import { useState } from 'react';
import { Bell, LogOut, Send, X } from 'lucide-react';
import {
  AVAILABLE_MODELS,
  DEFAULT_SYSTEM_PROMPT,
  type ThemeMode,
  type UserSettings,
} from '../types';
import {
  enablePushNotifications,
  getNotificationEnv,
  sendTestLocalNotification,
} from '../lib/notifications';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: UserSettings;
  onSave: (next: UserSettings) => Promise<void>;
  uid: string | null;
  isDemo: boolean;
  userEmail: string;
  onSignOut: () => void;
  onNotify: (msg: string) => void;
}

export function SettingsModal(props: SettingsModalProps) {
  if (!props.open) return null;
  return <SettingsModalContent key={props.settings.model + props.settings.theme} {...props} />;
}

function SettingsModalContent({
  onClose,
  settings,
  onSave,
  uid,
  isDemo,
  userEmail,
  onSignOut,
  onNotify,
}: SettingsModalProps) {
  const [model, setModel] = useState(settings.model);
  const [systemPrompt, setSystemPrompt] = useState(settings.systemPrompt);
  const [theme, setTheme] = useState<ThemeMode>(settings.theme);
  const [saving, setSaving] = useState(false);
  const [notifStatus, setNotifStatus] = useState('');
  const [notifBusy, setNotifBusy] = useState(false);

  const env = getNotificationEnv();
  const isPresetModel = AVAILABLE_MODELS.some((m) => m.id === model);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave({
        model: model.trim() || AVAILABLE_MODELS[0].id,
        systemPrompt: systemPrompt.trim() || DEFAULT_SYSTEM_PROMPT,
        theme,
      });
      onNotify('Nastavení uloženo.');
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleEnablePush = async () => {
    setNotifBusy(true);
    setNotifStatus('');
    try {
      const res = await enablePushNotifications(uid);
      setNotifStatus(res.message);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setNotifStatus(`Chyba aktivace notifikací: ${message}`);
    } finally {
      setNotifBusy(false);
    }
  };

  const handleTestNotif = async () => {
    const ok = await sendTestLocalNotification();
    if (ok) {
      setNotifStatus('Testovací notifikace odeslána.');
    } else {
      setNotifStatus('Nejdřív povol notifikace tlačítkem výše.');
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose} role="presentation">
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="settings-title" className="modal-title">
            Nastavení asistenta
          </h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Zavřít">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="field">
            <label htmlFor="model-select" className="field-label">
              Model Gemini
            </label>
            <select
              id="model-select"
              className="select"
              value={isPresetModel ? model : 'custom'}
              onChange={(e) => {
                if (e.target.value !== 'custom') setModel(e.target.value);
              }}
            >
              {AVAILABLE_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label} — {m.note}
                </option>
              ))}
              <option value="custom">Vlastní ID modelu…</option>
            </select>
            <input
              id="model-custom-input"
              className="input"
              type="text"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder="např. gemini-3.8-flash"
              aria-label="Identifikátor modelu Gemini"
            />
          </div>

          <div className="field">
            <label htmlFor="system-prompt-input" className="field-label">
              Osobnost a instrukce (systémový prompt)
            </label>
            <textarea
              id="system-prompt-input"
              className="textarea"
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              placeholder="Popiš, jak se má asistent chovat..."
            />
            <p className="field-help">
              Ukládá se do Firestore a platí na všech tvých zařízeních.
            </p>
          </div>

          <div className="field">
            <span className="field-label">Vzhled</span>
            <div className="segmented" role="radiogroup" aria-label="Barevný režim">
              {(
                [
                  ['system', 'Systém'],
                  ['light', 'Světlý'],
                  ['dark', 'Tmavý'],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={`seg-btn${theme === value ? ' active' : ''}`}
                  onClick={() => setTheme(value)}
                  role="radio"
                  aria-checked={theme === value}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <span className="field-label">Notifikace (iOS / Desktop)</span>
            {env.isIos && !env.isStandalone && (
              <div className="notice-box">
                <strong>Pro notifikace na iPhonu:</strong> v Safari klepni na tlačítko{' '}
                <strong>Sdílet</strong> → <strong>Přidat na plochu</strong>. Pak aplikaci otevři
                z nové ikony na ploše a vrať se sem povolit upozornění.
              </div>
            )}
            <div className="btn-row">
              <button
                id="enable-push-btn"
                type="button"
                className="btn btn-secondary"
                onClick={handleEnablePush}
                disabled={notifBusy}
              >
                <Bell size={15} />
                <span>
                  {env.permission === 'granted'
                    ? 'Obnovit registraci zařízení'
                    : 'Povolit notifikace'}
                </span>
              </button>
              {env.permission === 'granted' && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleTestNotif}
                >
                  <Send size={14} />
                  <span>Otestovat</span>
                </button>
              )}
            </div>
            {notifStatus && <p className="field-help">{notifStatus}</p>}
          </div>

          <div className="field">
            <span className="field-label">Účet</span>
            <p className="field-help">
              {isDemo
                ? 'Provozuješ aplikaci v lokálním ukázkovém režimu.'
                : `Přihlášen jako ${userEmail}`}
            </p>
            <div className="btn-row">
              <button type="button" className="btn btn-danger" onClick={onSignOut}>
                <LogOut size={15} />
                <span>{isDemo ? 'Opustit demo režim' : 'Odhlásit se'}</span>
              </button>
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Zrušit
          </button>
          <button
            id="save-settings-btn"
            type="button"
            className="btn btn-primary"
            onClick={handleSave}
            disabled={saving}
          >
            {saving ? 'Ukládám…' : 'Uložit'}
          </button>
        </div>
      </div>
    </div>
  );
}
