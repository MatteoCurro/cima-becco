import { useEffect, useRef, useState } from 'react';
import { accountHref, SETTINGS_SECTIONS, useAccountRoute, type SettingsSection } from '../lib/accountRoute';
import { useAuthUser, type AuthUser } from '../lib/auth';
import { PrivateAccountHeading } from './AccountIdentity';
import { PrivateAccountFrame } from './PrivateAccountFrame';
import { ProfileCoverSettings,PROFILE_COVER_ENABLED } from './ProfileCover';
import { PublicProfileSettings } from './PublicProfileSettings';
import { AuthModal } from './AuthModal';
import { DeleteAccountDialog } from './DeleteAccountDialog';
import { SettingsAccount } from './SettingsAccount';
import { SettingsData } from './SettingsData';
import { SettingsProfile } from './SettingsProfile';
import { ArchiveIcon, ArrowLeftIcon, ShieldIcon, UserIcon } from './icons';

const SECTION_LABEL: Record<SettingsSection, string> = {
  profile: 'Profilo',
  account: 'Accesso',
  data: 'Dati',
};

const SECTION_ICON: Record<SettingsSection, JSX.Element> = {
  profile: <UserIcon size={20} />,
  account: <ShieldIcon />,
  data: <ArchiveIcon />,
};

/**
 * A username edit handed to the next mount. Leaving the page unmounts it, so
 * when someone cancels the "unsaved changes" prompt the page re-opens and picks
 * the field back up from here (read once, then cleared).
 */
let restoredDraft: string | null = null;

const LEAVE_PROMPT = 'Hai modifiche non salvate. Vuoi uscire senza salvarle?';

/**
 * Settings (#settings/<section>): a nav card on the left, one section on the
 * right. The username draft lives here so moving between sections keeps it.
 */
export function SettingsPage() {
  const user = useAuthUser();
  const route = useAccountRoute();
  const section = route.page === 'settings' ? route.section : 'profile';
  const [authOpen, setAuthOpen] = useState(false);
  const [draft, setDraft] = useState<string | null>(() => {
    const kept = restoredDraft;
    restoredDraft = null;
    return kept;
  });
  // Set while the delete dialog is open; the dialog outlives the signed-in
  // state so it can say "deleted" after the account is gone.
  const [deleting, setDeleting] = useState<AuthUser | null>(null);

  const dirty = user !== null && draft !== null && draft.trim() !== user.username;
  const latest = useRef(draft);
  latest.current = draft;

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    const onHashChange = (event: HashChangeEvent) => {
      // Moving between settings sections keeps the draft; leaving them asks.
      if (window.location.hash.startsWith('#settings')) return;
      if (window.confirm(LEAVE_PROMPT)) return;
      restoredDraft = latest.current;
      window.location.replace(event.oldURL);
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    window.addEventListener('hashchange', onHashChange);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.removeEventListener('hashchange', onHashChange);
    };
  }, [dirty]);

  return (
    <PrivateAccountFrame overlays={<>
      {authOpen && <AuthModal onClose={() => setAuthOpen(false)} />}
      {deleting && <DeleteAccountDialog user={deleting} onClose={() => setDeleting(null)} />}
    </>}>
      {user ? (
        <>
          <PrivateAccountHeading user={user} action={<a className="ac-btn soft" href={accountHref.routes}>
            <ArrowLeftIcon size={18} /> Torna al diario
          </a>} />
          <nav className="cb-personal-tabs" aria-label="Sezioni delle impostazioni">
            {SETTINGS_SECTIONS.map(id => <a key={id} href={accountHref.settings(id)}
              aria-current={id === section ? 'page' : undefined}>
              {SECTION_ICON[id]}{SECTION_LABEL[id]}
            </a>)}
          </nav>
          <div className="cb-personal-settings">
            <h2>Impostazioni {section === 'profile' ? 'del profilo' : section === 'account' ? 'di accesso' : 'dei dati'}</h2>
            {section === 'profile' && <>
              <SettingsProfile user={user} draft={draft} onDraft={setDraft} />
              <PublicProfileSettings />
              {PROFILE_COVER_ENABLED&&<ProfileCoverSettings key={user.id} ownerId={user.id}/>}
            </>}
            {section === 'account' && <SettingsAccount user={user} onDelete={() => setDeleting(user)} />}
            {section === 'data' && <SettingsData />}
          </div>
        </>
      ) : !deleting && (
        <div className="ac-signed-out">
          <h1 className="ac-h2">Impostazioni del profilo</h1>
          <p>Accedi per gestire il tuo profilo e il tuo account.</p>
          <button type="button" className="ac-btn primary" onClick={() => setAuthOpen(true)}>Accedi</button>
        </div>
      )}
    </PrivateAccountFrame>
  );
}
