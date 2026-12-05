import { lazy, Suspense, useEffect, useState } from 'react';
import { useAuthUser } from '../lib/auth';
import { COMMUNITY_ACCOUNTS_READY } from '../lib/communityAccess';
import { homeHref } from '../lib/navigation';
import { isEditorialAdmin } from '../lib/editorialCms';
import { AuthModal } from './AuthModal';
import { OrganizationEditorialCms } from './OrganizationEditorialCms';
import { EditorialWorkspaceShell } from './EditorialWorkspaceShell';
import { SiteHeader } from './SiteChrome';
import {editorialAdminHref} from '../lib/editorialNavigation';
import type {ReactNode} from 'react';
import {EDITORIAL_MEDIA_ENABLED,editorialMediaHref,isEditorialMediaView} from '../lib/editorialMediaNavigation';
import './editorialAdmin.css';

const editorEnabled = import.meta.env.VITE_EDITORIAL_ADMIN_ENABLED === 'true';

const unifiedWorkspace = import.meta.env.VITE_EDITORIAL_ADMIN_WORKSPACE_ENABLED === 'true';

const LazyMedia = EDITORIAL_MEDIA_ENABLED
  ? lazy(()=>import('./EditorialAdminMedia').then(module=>({default:module.EditorialAdminMedia}))) : null;

export function EditorialAdminPage() {
  const user = useAuthUser();
  const [login, setLogin] = useState(false);
  if (!editorEnabled || !COMMUNITY_ACCOUNTS_READY)
    return <AdminFrame><p>Accesso amministrativo non disponibile.</p></AdminFrame>;
  if (user) return <AdminSession key={user.id} />;
  return <AdminFrame>
    <p>Accedi con il tuo account per verificare i permessi.</p>
    <button type="button" onClick={() => setLogin(true)}>Accedi</button>
    {login && <AuthModal onClose={() => setLogin(false)} />}
  </AdminFrame>;
}

function AdminFrame({children}:{children:ReactNode}) {
  return <main className="cb-org-admin">
    <a href={homeHref()}>Cima Becco</a>
    <h1>Amministrazione editoriale</h1>
    {children}
  </main>;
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
  if (view !== 'ready') return <AdminFrame><p role="status">{view === 'loading' ? 'Verifica dei permessi…'
    : view === 'denied' ? 'Accesso riservato agli amministratori.'
    : 'Impossibile verificare i permessi. Nessun dato amministrativo è stato caricato.'}</p></AdminFrame>;

  const media=Boolean(LazyMedia && isEditorialMediaView(window.location.search));
  const content = media && LazyMedia ? <Suspense fallback={<p role="status">Apertura libreria media…</p>}>
    <LazyMedia workspaceNav={unifiedWorkspace} />
  </Suspense> : <OrganizationEditorialCms workspaceNav={unifiedWorkspace} />;
  if (!unifiedWorkspace) return <AdminFrame>{content}</AdminFrame>;
  // The navigation and the private media/editor components stay behind the existing account check.
  return <><SiteHeader center={null}/>
    <EditorialWorkspaceShell context="Amministrazione" title={media?'Libreria Media':'Contenuti dell’Atlante'}
      navigation={[
        {href:editorialAdminHref(),label:'Contenuti',current:!media},
        ...(LazyMedia?[{href:editorialMediaHref(),label:'Libreria Media',current:media}]:[]),
      ]}>
      <div className="cb-org-admin--workspace">{content}</div>
    </EditorialWorkspaceShell>
  </>;
}
