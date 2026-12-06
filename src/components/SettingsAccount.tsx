import { useState, type FormEvent } from 'react';
import { errorText } from '../lib/api';
import { changePassword, logOut, type AuthUser } from '../lib/auth';
import { CheckIcon, ExternalLinkIcon } from './icons';

/** Settings › Account: how you sign in, and deleting the account. */
export function SettingsAccount({ user, onDelete }: { user: AuthUser; onDelete: () => void }) {
  const hasGoogle = user.providers.includes('google');
  const hasPassword = user.providers.includes('email');

  return (
    <>
      <section className="ac-card" aria-labelledby="ac-signin-title">
        <h3 id="ac-signin-title">Accesso all’account</h3>
        <dl className="ac-kv">
          <div>
            <dt>Email</dt>
            <dd>
              {user.email}
              <small>Non viene mostrato pubblicamente.</small>
            </dd>
          </div>
          {hasGoogle && (
            <div>
              <dt>Google</dt>
              <dd>
                <span className="ac-badge ok">
                  <CheckIcon size={12} /> Collegato
                </span>
                <a className="ac-link" href="https://myaccount.google.com/" target="_blank" rel="noreferrer">
                  Gestisci account Google <ExternalLinkIcon size={14} />
                </a>
              </dd>
            </div>
          )}
          {hasPassword && (
            <div>
              <dt>Password</dt>
              <dd>Email e password</dd>
            </div>
          )}
        </dl>
        {hasGoogle && !hasPassword && <p className="ac-help">Google è il tuo unico metodo di accesso e non può essere scollegato.</p>}
        {hasPassword && <PasswordForm />}
        <button type="button" className="ac-btn soft" onClick={() => void logOut()}>
          Esci da questo dispositivo
        </button>
      </section>


      <section className="ac-card" aria-labelledby="ac-delete-title">
        <h3 id="ac-delete-title">Elimina account</h3>
        <div className="ac-delete-grid">
          <div className="ac-delete-panel">
            <h4>Cosa viene eliminato</h4>
            <ul>
              <li>Profilo, foto e nickname</li>
              <li>Percorsi e luoghi salvati</li>
              {hasGoogle && <li>Il collegamento all’accesso con Google</li>}
            </ul>
          </div>
          <div className="ac-delete-panel stays">
            <h4>Attenzione ai contenuti condivisi</h4>
            <ul>
              <li>Le copie di foto o tracce scaricate o condivise fuori dal sito non possono essere ritirate.</li>
            </ul>
          </div>
        </div>
        <button type="button" className="ac-btn danger-soft" aria-haspopup="dialog" onClick={onDelete}>
          Elimina account…
        </button>
      </section>
    </>
  );
}

/** Password accounts only: Google accounts have nothing to change here. */
function PasswordForm() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const short = next.length > 0 && next.length < 8;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!current || next.length < 8 || busy) return;
    setBusy(true);
    setError(null);
    setDone(false);
    try {
      await changePassword(current, next);
      setCurrent('');
      setNext('');
      setDone(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="ac-subform" onSubmit={(event) => void submit(event)} noValidate>
      <label className="ac-label" htmlFor="ac-current-pw">
        Password attuale
      </label>
      <input id="ac-current-pw" className="ac-input" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
      <label className="ac-label" htmlFor="ac-new-pw">
        Nuova password
      </label>
      <input
        id="ac-new-pw"
        className="ac-input"
        type="password"
        autoComplete="new-password"
        value={next}
        aria-invalid={short ? true : undefined}
        aria-describedby="ac-new-pw-help"
        onChange={(e) => setNext(e.target.value)}
      />
      <p id="ac-new-pw-help" className={short ? 'ac-field-error' : 'ac-help'}>
        {short ? 'Usa almeno 8 caratteri.' : 'Almeno 8 caratteri. Cambiarla disconnette gli altri dispositivi.'}
      </p>
      <div className="ac-actions">
        <button type="submit" className="ac-btn ink" disabled={!current || next.length < 8 || busy}>
          {busy ? 'Aggiornamento…' : 'Cambia password'}
        </button>
        {done && (
          <span className="ac-ok" role="status">
            <CheckIcon size={12} /> Password aggiornata.
          </span>
        )}
      </div>
      {error && (
        <p className="ac-field-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
