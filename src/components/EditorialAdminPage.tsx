import { lazy, Suspense, useEffect, useState } from 'react';
import { useAuthUser } from '../lib/auth';
import { COMMUNITY_ACCOUNTS_READY } from '../lib/communityAccess';
import { homeHref } from '../lib/navigation';
import { isEditorialAdmin } from '../lib/editorialCms';
import { AuthModal } from './AuthModal';
import { OrganizationEditorialCms } from './OrganizationEditorialCms';
import {EDITORIAL_MEDIA_ENABLED,isEditorialMediaView} from '../lib/editorialMediaNavigation';
import './editorialAdmin.css';

const editorEnabled = import.meta.env.VITE_EDITORIAL_ADMIN_ENABLED === 'true';

const LazyMedia = EDITORIAL_MEDIA_ENABLED
  ? lazy(()=>import('./EditorialAdminMedia').then(module=>({default:module.EditorialAdminMedia}))) : null;

export function EditorialAdminPage() {
  const user = useAuthUser();
  const [login, setLogin] = useState(false);
  return (
    <main className="cb-org-admin">
      <a href={homeHref()}>Cima Becco</a>
      <h1>Amministrazione editoriale</h1>
      {!editorEnabled || !COMMUNITY_ACCOUNTS_READY ? <p>Accesso amministrativo non disponibile.</p>
        : user ? <AdminSession key={user.id} />
        : <>
          <p>Accedi con il tuo account per verificare i permessi.</p>
          <button type="button" onClick={() => setLogin(true)}>Accedi</button>
          {login && <AuthModal onClose={() => setLogin(false)} />}
        </>}
    </main>
  );
}

function AdminSession() {
  const [view, setView] = useState<'loading' | 'denied' | 'ready' | 'error'>('loading');
  useEffect(() => {
    let current = true;
    isEditorialAdmin()
      .then(allowed => { if (current) setView(allowed ? 'ready' : 'denied'); })
      .catch(() => { if (current) setView('error'); });
    return () => { current = false; };
  }, []);
  if (view === 'ready') {
    if (LazyMedia && isEditorialMediaView(window.location.search)) return <Suspense fallback={<p role="status">Apertura libreria media…</p>}>
      <LazyMedia />
    </Suspense>;
    return <OrganizationEditorialCms />;
  }
  return <p role="status">{view === 'loading' ? 'Verifica dei permessi…'
    : view === 'denied' ? 'Accesso riservato agli amministratori.'
    : 'Impossibile verificare i permessi. Nessun dato amministrativo è stato caricato.'}</p>;
}
