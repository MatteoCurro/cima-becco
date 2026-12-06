import { AtlasIcon } from './AtlasIcon';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError, errorText } from '../lib/api';
import { changeUsername, removeAvatar, uploadAvatar, type AuthUser } from '../lib/auth';
import { USERNAME_MAX, USERNAME_MIN, usernameProblem } from '../lib/username';
import { generateBattleName } from '../lib/nicknameGenerator';
import { Avatar, prepareAvatar } from './Avatar';
import { CheckIcon } from './icons';

interface Props {
  user: AuthUser;
  /** The unsaved username, or null when the field shows the saved one. */
  draft: string | null;
  onDraft: (value: string | null) => void;
}

/** Settings › Profile: photo and public username. */
export function SettingsProfile({ user, draft, onDraft }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const value = draft ?? user.username;
  const trimmed = value.trim();
  const dirty = trimmed !== user.username;

  // Rule errors wait for the first blur or submit, so typing a name is never
  // scolded halfway; after that they follow the input and clear when it is valid.
  const [touched, setTouched] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedAs, setSavedAs] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoMessage, setPhotoMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const rule = !usernameProblem(value) ? null
    : trimmed.length < USERNAME_MIN ? 'Inserisci almeno 3 caratteri.'
    : trimmed.length > USERNAME_MAX ? 'Non superare i 24 caratteri.'
    : 'Usa solo lettere senza accenti, numeri, punti, trattini o underscore.';
  const problem = serverError ?? (touched ? rule : null);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!dirty || saving) return;
    setTouched(true);
    if (rule) return;
    setSaving(true);
    setServerError(null);
    setSavedAs(null);
    try {
      await changeUsername(trimmed);
      onDraft(null);
      setTouched(false);
      setSavedAs(trimmed);
      setToast('Nickname aggiornato');
    } catch (err) {
      setServerError(err instanceof ApiError && err.status === 409 ? `@${trimmed} è già in uso. Scegline un altro.` : errorText(err));
    } finally {
      setSaving(false);
    }
  };

  const cancel = () => {
    onDraft(null);
    setTouched(false);
    setServerError(null);
  };

  const pickPhoto = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setPhotoMessage({ ok: false, text: 'Il file scelto non è un’immagine.' });
      return;
    }
    await runPhoto(async () => uploadAvatar(await prepareAvatar(file)), 'Foto del profilo aggiornata.');
  };

  const runPhoto = async (work: () => Promise<void>, done: string) => {
    setPhotoBusy(true);
    setPhotoMessage(null);
    try {
      await work();
      setPhotoMessage({ ok: true, text: done });
    } catch (err) {
      setPhotoMessage({ ok: false, text: errorText(err) });
    } finally {
      setPhotoBusy(false);
    }
  };

  return (
    <>
      <section className="ac-card" aria-labelledby="account-photo">
        <h3 id="account-photo">Foto del profilo</h3>
        <div className="ac-photo">
          <Avatar url={user.avatarUrl} username={user.username} size={72} />
          <div>
            <button type="button" className="ac-btn soft" disabled={photoBusy} onClick={() => fileRef.current?.click()}>
              {photoBusy ? 'Caricamento…' : 'Carica foto'}
            </button>
            {user.avatarUrl && (
              <button type="button" className="ac-link" disabled={photoBusy} onClick={() => void runPhoto(removeAvatar, 'Foto del profilo rimossa.')}>
                Rimuovi foto
              </button>
            )}
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(event) => {
              void pickPhoto(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
        </div>
        {photoMessage && (
          <p className={photoMessage.ok ? 'ac-ok' : 'ac-field-error'} role={photoMessage.ok ? 'status' : 'alert'}>
            {photoMessage.ok && <CheckIcon size={12} />} {photoMessage.text}
          </p>
        )}

      </section>
      <form className="ac-card" onSubmit={(event) => void submit(event)} noValidate aria-labelledby="account-nickname">
        <h3 id="account-nickname">Come ti chiami sul Becco?</h3>
        <label className="ac-label" htmlFor="ac-username">
          Nickname
        </label>
        <div className={`ac-field${problem ? ' bad' : ''}`}>
          <span className="ac-at" aria-hidden="true">
            @
          </span>
          <input
            id="ac-username"
            type="text"
            autoComplete="username"
            autoCapitalize="off"
            spellCheck={false}
            value={value}
            aria-invalid={problem ? true : undefined}
            aria-describedby="ac-username-help ac-username-error"
            onChange={(event) => {
              onDraft(event.target.value);
              setServerError(null);
              setSavedAs(null);
            }}
            onBlur={() => setTouched(true)}
          />
          <span className="ac-count" aria-hidden="true">
            {value.length}/{USERNAME_MAX}
          </span>
        </div>
        <p id="ac-username-error" className="ac-field-error" role="alert">
          {problem}
        </p>
        <p id="ac-username-help" className="ac-help">
          Da 3 a 24 caratteri: lettere senza accenti, numeri, punti, trattini o underscore.
        </p>
        <div className="ac-nickname-generator">
          <p className="ac-help">Il Becco ti trova un nome da battaglia. Puoi rigenerarlo quanto vuoi o inventarne uno tuo: finché non premi «Salva nickname», il nome attuale non cambia.</p>
          <button type="button" className="ac-btn soft" disabled={saving} onClick={() => {
            onDraft(generateBattleName(value));
            setTouched(false);
            setServerError(null);
            setSavedAs(null);
          }}><AtlasIcon name="dice" size={16}/> Fatti ribattezzare dal Becco</button>
        </div>
        <p className="ac-preview">
          Anteprima del nome: <strong>@{trimmed || user.username}</strong>
        </p>
        {savedAs && !dirty && (
          <p className="ac-ok" role="status">
            <CheckIcon size={12} /> Nickname salvato: @{savedAs}.
          </p>
        )}

        <div className="ac-savebar">
          <span className="ac-savebar-state" aria-live="polite">
            {saving ? (
              <>
                <span className="ac-spin" aria-hidden="true" /> Salvataggio…
              </>
            ) : dirty ? (
              'Modifiche non salvate'
            ) : null}
          </span>
          <button type="button" className="ac-btn soft" disabled={!dirty || saving} onClick={cancel}>
            Annulla
          </button>
          <button type="submit" className="ac-btn ink" disabled={!dirty || saving}>
            Salva nickname
          </button>
        </div>
      </form>
      {toast && (
        <div className="ac-toast" role="status">
          <CheckIcon size={14} /> {toast}
        </div>
      )}
    </>
  );
}
