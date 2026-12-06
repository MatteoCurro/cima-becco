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
import {adminOverviewHref,readAdminOverviewView} from '../lib/editorialAdminOverview';
import type {ReactNode} from 'react';
import {EDITORIAL_MEDIA_ENABLED,editorialMediaHref,readEditorialMediaView} from '../lib/editorialMediaNavigation';
import './editorialAdmin.css';

const editorEnabled = import.meta.env.VITE_EDITORIAL_ADMIN_ENABLED === 'true';

const unifiedWorkspace = import.meta.env.VITE_EDITORIAL_ADMIN_WORKSPACE_ENABLED === 'true';

const LazyOverview=lazy(()=>import('./EditorialAdminOverview').then(module=>({default:module.EditorialAdminOverview})));
const titles={overview:'Panoramica',claims:'Riscatti',assignments:'Incarichi'} as const;

const LazyMedia = EDITORIAL_MEDIA_ENABLED
  ? lazy(()=>import('./EditorialAdminMedia').then(module=>({default:module.EditorialAdminMedia}))) : null;

export function EditorialAdminPage() {
  const user = useAuthUser();
  const [login, setLogin] = useState(false);
  if (!editorEnabled || !COMMUNITY_ACCOUNTS_READY)
    return <AdminFrame><p>Accesso amministrativo non disponibile.</p></AdminFrame>;
  if (user) return <AdminSession key={user.id} accountId={user.id} />;
  return <AdminFrame>
    <p>Accedi con il tuo account per verificare i permessi.</p>
    <button className="btn btn-accent" type="button" onClick={() => setLogin(true)}>Accedi</button>
    {login && <AuthModal onClose={() => setLogin(false)} />}
  </AdminFrame>;
}

function AdminFrame({children}:{children:ReactNode}) {
  return <><SiteHeader center={null}/>
    <EditorialWorkspaceShell context="Amministrazione" title="Amministrazione editoriale"
      returnLink={{href:homeHref(),label:"Cima Becco"}} navigation={[]}>
      <div className="cb-editorial-workspace__panel">{children}</div>
    </EditorialWorkspaceShell></>;
}

function AdminSession({accountId}:{accountId:string}) {
  const [selectedName,setSelectedName]=useState<string|null>(null);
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

  const mediaView=LazyMedia?readEditorialMediaView(window.location.search):null;
  const media=mediaView!==null;
  const overview=media?null:readAdminOverviewView(window.location.search);
  const content = media && LazyMedia ? <Suspense fallback={<p role="status">Apertura libreria media…</p>}>
    <LazyMedia workspaceNav={unifiedWorkspace} gymId={mediaView?.gymId}/>
  </Suspense> : overview ? <Suspense fallback={<p role="status">Apertura della console…</p>}>
    <LazyOverview key={overview} view={overview} accountId={accountId}/>
  </Suspense> : <OrganizationEditorialCms workspaceNav onSelectedName={setSelectedName}/>;
  // The navigation and the private media/editor components stay behind the existing account check.
  return <><SiteHeader center={null}/>
    <EditorialWorkspaceShell context="Amministrazione" title={media?'Libreria Media':overview?titles[overview]:selectedName??'Contenuti dell’Atlante'}
      returnLink={mediaView?.gymId?{href:editorialAdminHref({kind:'gym',atlasId:mediaView.gymId}),label:'Torna alla gestione della scheda'}:undefined}
      navigation={[
        {href:adminOverviewHref('overview'),label:'Panoramica',current:overview==='overview'},
        {href:adminOverviewHref('claims'),label:'Riscatti',current:overview==='claims'},
        {href:adminOverviewHref('assignments'),label:'Incarichi',current:overview==='assignments'},
        {href:editorialAdminHref(),label:'Contenuti',current:!media&&!overview},
        ...(LazyMedia?[{href:editorialMediaHref(),label:'Libreria Media',current:media}]:[]),
      ]}>
      <div className="cb-org-admin--workspace">{content}</div>
    </EditorialWorkspaceShell>
  </>;
}
