import { AtlasIcon } from './AtlasIcon';
import { useEffect, useRef, useState } from 'react';
import { GOOGLE_CLIENT_ID, finishPasswordReset, logIn, logInWithGoogle, resendConfirmation, resetPasswordForEmail, signUp } from '../lib/auth';
import { ApiError, errorText } from '../lib/api';
import { COMMUNITY_ACCOUNTS_READY, COMMUNITY_PUBLIC_SIGNUP_ENABLED } from '../lib/communityAccess';
import { loadGis } from '../lib/gis';
import { generateBattleName } from '../lib/nicknameGenerator';
import { Modal } from './Modal';

/**
 * The one "Log in or sign up" dialog. Email sign-up asks for a username (the
 * handle shown on contributions); logging in takes the email address.
 * Google sign-in renders the official button when VITE_GOOGLE_CLIENT_ID is
 * set — without it the divider and button stay hidden.
 */
export function AuthModal({ onClose }: { onClose: () => void }) {
  const [mode, setMode] = useState<'signup' | 'login'>(COMMUNITY_PUBLIC_SIGNUP_ENABLED ? 'signup' : 'login');
  const [username, setUsername] = useState(() => COMMUNITY_PUBLIC_SIGNUP_ENABLED ? generateBattleName() : '');
  const [usernameSuggested, setUsernameSuggested] = useState(true);
  const [email, setEmail] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmEmail, setConfirmEmail] = useState('');
  const [resent, setResent] = useState<'no' | 'busy' | 'yes'>('no');
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [forgotId, setForgotId] = useState('');
  const [forgotSent, setForgotSent] = useState(false);
  const googleRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID || !COMMUNITY_ACCOUNTS_READY) return;
    let cancelled = false;
    loadGis()
      .then((google) => {
        const el = googleRef.current;
        if (cancelled || !el) return;
        google.accounts.id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          callback: ({ credential }) => {
            setBusy(true);
            setError(null);
            void logInWithGoogle(credential)
              .then(() => onCloseRef.current())
              .catch((err: unknown) => setError(errorText(err)))
              .finally(() => setBusy(false));
          },
        });
        el.replaceChildren();
        google.accounts.id.renderButton(el, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          shape: 'pill',
          text: mode === 'signup' ? 'signup_with' : 'signin_with',
          width: Math.max(200, Math.min(400, el.offsetWidth || 320)),
        });
      })
      .catch(() => {
        // No script, no button: email sign-up still works.
      });
    return () => {
      cancelled = true;
    };
  }, [mode]);

  const submit = async () => {
    setBusy(true);
    setError(null);
    setUnconfirmed(false);
    try {
      if (mode === 'signup') {
        if (!COMMUNITY_PUBLIC_SIGNUP_ENABLED) throw new ApiError('Le registrazioni non sono ancora aperte.', 403);
        if (await signUp(username, email, password, usernameSuggested)) {
          setConfirmEmail(email.trim());
          return;
        }
      } else await logIn(identifier, password);
      onClose();
    } catch (err) {
      setError(errorText(err));
      // 403 from logIn means "confirm your email first" — offer a resend.
      setUnconfirmed(err instanceof ApiError && err.status === 403);
    } finally {
      setBusy(false);
    }
  };

  const resendFor = async (id: string) => {
    setResent('busy');
    setError(null);
    try {
      await resendConfirmation(id);
      setResent('yes');
    } catch (err) {
      setError(errorText(err));
      setResent('no');
    }
  };

  const sendReset = async () => {
    setBusy(true);
    setError(null);
    try {
      await resetPasswordForEmail(forgotId);
      setForgotSent(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  // Gmail e qualunque indirizzo valido possono usare email e password.
  // Il provider Google, se abilitato in futuro, è sempre un'alternativa.
  const ready =
    mode === 'signup'
      ? COMMUNITY_PUBLIC_SIGNUP_ENABLED && username.trim().length >= 3 &&
        /\S+@\S+\.\S+/.test(email.trim()) &&
        password.length >= 8 &&
        confirmPassword === password
      : /\S+@\S+\.\S+/.test(identifier.trim()) && password.length > 0;

  if (!COMMUNITY_ACCOUNTS_READY) {
    return (
      <Modal title="Account in preparazione" onClose={onClose}>
        <p className="profile-note">Le registrazioni di Cima Becco non sono ancora attive. L’Atlante è consultabile gratuitamente, senza account.</p>
        <p className="profile-note">Attiveremo login e profili soltanto dopo aver verificato la sicurezza del database dedicato.</p>
      </Modal>
    );
  }

  if (confirmEmail) {
    return (
      <Modal
        title="Controlla la tua email"
        onClose={onClose}
        footer={
          <button
            type="button"
            className="btn btn-dark"
            onClick={() => {
              setConfirmEmail('');
              setMode('login');
              setPassword('');
              setConfirmPassword('');
              setError(null);
            }}
          >
            Torna all’accesso
          </button>
        }
      >
        <p className="profile-note">
          Abbiamo inviato un link di conferma a <strong>{confirmEmail}</strong>. Aprilo per attivare il tuo account, poi accedi.
        </p>
        <p className="profile-note">
          Non è arrivata? Controlla la cartella spam oppure{' '}
          <button type="button" className="profile-link" disabled={resent !== 'no'} onClick={() => void resendFor(confirmEmail)}>
            {resent === 'busy' ? 'Invio…' : 'invia di nuovo'}
          </button>
          .
        </p>
        {resent === 'yes' && <p className="profile-ok">Email inviata. Attendi qualche minuto.</p>}
        {error && <p className="review-error">{error}</p>}
      </Modal>
    );
  }

  if (forgot) {
    return (
      <Modal
        title="Recupera la password"
        onClose={onClose}
        footer={
          forgotSent ? (
            <button
              type="button"
              className="btn btn-dark"
              onClick={() => {
                setForgot(false);
                setForgotSent(false);
                setError(null);
              }}
            >
              Torna all’accesso
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-dark"
              disabled={busy || !/\S+@\S+\.\S+/.test(forgotId.trim())}
              onClick={() => void sendReset()}
            >
              {busy ? 'Invio…' : 'Invia link di recupero'}
            </button>
          )
        }
      >
        {forgotSent ? (
          <>
            <p className="profile-note">
              Se esiste un account per <strong>{forgotId.trim()}</strong>, riceverai un link per scegliere una nuova password.
            </p>
            {error && <p className="review-error">{error}</p>}
          </>
        ) : (
          <form
            className="auth-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (!busy && /\S+@\S+\.\S+/.test(forgotId.trim())) void sendReset();
            }}
          >
            <label className="field">
              Indirizzo email
              <input
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={forgotId}
                onChange={(event) => setForgotId(event.target.value)}
              />
            </label>
            <p className="profile-note">Il link verrà inviato all’indirizzo associato all’account.</p>
            {error && <p className="review-error">{error}</p>}
          </form>
        )}
      </Modal>
    );
  }

  return (
    <Modal
      title={COMMUNITY_PUBLIC_SIGNUP_ENABLED ? 'Accedi o registrati' : 'Accedi a Cima Becco'}
      onClose={onClose}
      footer={
        <button type="button" className="btn btn-dark" disabled={busy || !ready} onClick={() => void submit()}>
          {busy ? 'Un momento…' : mode === 'signup' ? 'Crea account' : 'Accedi'}
        </button>
      }
    >
      <form
        className="auth-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (ready && !busy) void submit();
        }}
      >
        <div className="seg-tabs auth-tabs" role="tablist" aria-label="Accesso account">
          {COMMUNITY_PUBLIC_SIGNUP_ENABLED && <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            className={mode === 'signup' ? 'on' : ''}
            onClick={() => {
              setMode('signup');
              setError(null);
            }}
          >
            Registrati
          </button>}
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={mode === 'login' ? 'on' : ''}
            onClick={() => {
              setMode('login');
              setError(null);
            }}
          >
            Accedi
          </button>
        </div>
        {!COMMUNITY_PUBLIC_SIGNUP_ENABLED && (
          <p className="profile-note">Area personale in beta: possono accedere gli account già invitati e verificati. Le nuove registrazioni saranno disponibili dopo il collaudo completo.</p>
        )}
        {GOOGLE_CLIENT_ID && (
          <>
            <div className="auth-google" ref={googleRef} />
            <div className="auth-divider" aria-hidden="true">
              <span>oppure</span>
            </div>
          </>
        )}
        {mode === 'signup' ? (
          <>
            <label className="field">
              Nome da battaglia
              <input
                type="text"
                autoComplete="username"
                maxLength={24}
                placeholder="es. camoscio-in-pigiama"
                value={username}
                onChange={(event) => {
                  setUsername(event.target.value);
                  setUsernameSuggested(false);
                }}
              />
            </label>
            <button type="button" className="profile-link" onClick={() => {
              setUsername(generateBattleName(username));
              setUsernameSuggested(true);
            }}><AtlasIcon name="dice" size={16}/> Fatti dare un altro nome dal Becco</button>
            <p className="profile-note">Il nome è solo una proposta: puoi scriverne uno tuo ora o dal profilo. Dopo la conferma email, nickname e biografia del profilo sono pubblici per impostazione iniziale; potrai renderlo privato nelle impostazioni. Email e preferiti restano privati; i GPX che pubblichi sono visibili se il profilo è pubblico. Se è già utilizzato, ne riceverai uno provvisorio modificabile dalle impostazioni. Leggi l’<a href="/#privacy">informativa privacy</a>.</p>
            <label className="field">
              Email
              <input
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </label>
            <label className="field">
              Password
              <input
                type="password"
                autoComplete="new-password"
                placeholder="Almeno 8 caratteri"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </label>
            <label className="field">
              Conferma password
              <input
                type="password"
                autoComplete="new-password"
                placeholder="Ripeti la password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
              />
            </label>
            {confirmPassword && confirmPassword !== password && (
              <p className="review-error">Le password non coincidono.</p>
            )}
          </>
        ) : (
          <>
            <label className="field">
              Indirizzo email
              <input
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={identifier}
                onChange={(event) => setIdentifier(event.target.value)}
              />
            </label>
            <label className="field">
              Password
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </label>
            <button
              type="button"
              className="profile-link auth-forgot"
              onClick={() => {
                setForgotId(identifier.trim());
                setForgot(true);
                setError(null);
                setUnconfirmed(false);
              }}
            >
              Password dimenticata?
            </button>
          </>
        )}
        {error && <p className="review-error">{error}</p>}
        {unconfirmed && (
          <p className="profile-note">
            <button type="button" className="profile-link" disabled={resent !== 'no'} onClick={() => void resendFor(identifier)}>
              {resent === 'busy' ? 'Invio…' : resent === 'yes' ? 'Inviata: controlla la tua email' : 'Invia di nuovo l’email di conferma'}
            </button>
          </p>
        )}
      </form>
    </Modal>
  );
}

/**
 * Completa inviti e recuperi password. Un account invitato può avere una
 * sessione valida ma non aver ancora scelto una password: il form usa
 * updateUser sul proprio JWT, senza richiedere la password precedente.
 */
export function SetPasswordModal({ onClose }: { onClose: () => void }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = password.length >= 8 && confirm === password;

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await finishPasswordReset(password);
      onClose();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Imposta la password"
      onClose={onClose}
      footer={
        <button type="button" className="btn btn-dark" disabled={busy || !ready} onClick={() => void submit()}>
          {busy ? 'Salvataggio…' : 'Salva la password'}
        </button>
      }
    >
      <form
        className="auth-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (ready && !busy) void submit();
        }}
      >
        <p className="profile-note">Hai aperto un invito o un link di recupero: la sessione è già stata verificata. Scegli una password personale per accedere anche in futuro. Alla conferma email il profilo (solo nickname e biografia) è pubblico, salvo che tu lo renda privato nelle impostazioni. Le attività restano riservate.</p>
        <label className="field">
          Nuova password
          <input
            type="password"
            autoComplete="new-password"
            placeholder="Almeno 8 caratteri"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        <label className="field">
          Conferma password
          <input
            type="password"
            autoComplete="new-password"
            placeholder="Ripeti la password"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
          />
        </label>
        {confirm && confirm !== password && <p className="review-error">Le password non coincidono.</p>}
        {error && <p className="review-error">{error}</p>}
      </form>
    </Modal>
  );
}
