import { LogIn, LogOut, Play } from 'lucide-react';
import { missingRequiredEnvVars } from '../lib/env';

interface AuthGateProps {
  mode: 'setup' | 'login' | 'unauthorized';
  email?: string;
  busy?: boolean;
  error?: string;
  onSignIn?: () => void;
  onSignOut?: () => void;
  onStartDemo?: () => void;
}

export function AuthGate({
  mode,
  email,
  busy,
  error,
  onSignIn,
  onSignOut,
  onStartDemo,
}: AuthGateProps) {
  return (
    <main className="gate-page">
      <div className="gate-card">
        <div className="gate-brand">
          <img
            src={`${import.meta.env.BASE_URL}icon-192.png`}
            alt="Asistent"
            className="gate-logo"
          />
          <div>
            <h1 className="gate-title">Osobní Asistent</h1>
          </div>
        </div>

        {mode === 'setup' && (
          <>
            <p className="gate-desc">
              Aplikace je připravená pro <strong>Variantu B</strong> (Firebase na účtu A, Gemini
              přes Cloudflare Worker proxy na účtu B a hosting na GitHub Pages). Stačí doplnit
              chybějící proměnné do <code>.env</code> (nebo do GitHub Actions Variables):
            </p>
            <ul className="env-list">
              {missingRequiredEnvVars.map((key) => (
                <li key={key}>{key}</li>
              ))}
            </ul>
            <p className="gate-desc">
              Přesný postup krok po kroku najdeš v souboru <code>README.md</code>.
            </p>
            <button
              id="start-demo-btn"
              type="button"
              className="btn btn-primary"
              onClick={onStartDemo}
            >
              <Play size={15} />
              <span>Vyzkoušet ukázkový režim</span>
            </button>
          </>
        )}

        {mode === 'login' && (
          <>
            <p className="gate-desc">
              Přihlas se svým Google účtem pro přístup k synchronizovaným konverzacím a Gemini.
            </p>
            {error && <div className="msg-error">{error}</div>}
            <button
              id="google-login-btn"
              type="button"
              className="btn btn-primary"
              onClick={onSignIn}
              disabled={busy}
            >
              <LogIn size={16} />
              <span>{busy ? 'Přihlašuji…' : 'Přihlásit se přes Google'}</span>
            </button>
            <p className="gate-note">
              Přístup je chráněný přes Firebase Auth, pravidla Firestore a zabezpečenou AI proxy.
            </p>
          </>
        )}

        {mode === 'unauthorized' && (
          <>
            <p className="gate-desc">
              Účet <strong>{email}</strong> nemá oprávnění používat tohoto asistenta. Pokud je to
              tvůj účet, přidej ho do <code>VITE_ALLOWED_EMAILS</code> a do{' '}
              <code>firestore.rules</code>.
            </p>
            <button type="button" className="btn btn-danger" onClick={onSignOut}>
              <LogOut size={16} />
              <span>Odhlásit se</span>
            </button>
          </>
        )}
      </div>
    </main>
  );
}
