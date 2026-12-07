import { lazy, Suspense, useEffect, useState } from 'react';
import { useAuthUser } from '../lib/auth';
import { COMMUNITY_ACCOUNTS_READY } from '../lib/communityAccess';
import { homeHref } from '../lib/navigation';
import { isEditorialAdmin } from '../lib/editorialCms';
import { AuthModal } from './AuthModal';
import { OrganizationEditorialCms } from './OrganizationEditorialCms';
import { EditorialWorkspaceShell } from './EditorialWorkspaceShell';
import { EditorialAdminConsole } from './EditorialAdminConsole';
import { SiteHeader } from './SiteChrome';
import {editorialAdminHref} from '../lib/editorialNavigation';
import {adminOverviewHref,readAdminOverviewView} from '../lib/editorialAdminOverview';
import type {ReactNode} from 'react';
import {EDITORIAL_MEDIA_ENABLED,editorialMediaHref,readEditorialMediaView} from '../lib/editorialMediaNavigation';
import './editorialAdmin.css';

const editorEnabled = import.meta.env.VITE_EDITORIAL_ADMIN_ENABLED === 'true';

const unifiedWorkspace = import.meta.env.VITE_EDITORIAL_ADMIN_WORKSPACE_ENABLED === 'true';

const LazyOverview=lazy(()=>import('./EditorialAdminOverview').then(module=>({default:module.EditorialAdminOverview})));
const pages={
  overview:{title:'Panoramica',description:'Rivedi le richieste in attesa e lo stato delle schede che gestisci.'},
  claims:{title:'Richieste di riscatto',description:'Esamina le richieste di accesso delle palestre e delle sezioni CAI.'},
  assignments:{title:'Incarichi',description:'Controlla chi può gestire una scheda e quando scade l’incarico.'},
} as const;

const LazyGpxReview = import.meta.env.VITE_COMMUNITY_GPX_ENABLED === 'true'
  ? lazy(()=>import('./EditorialGpxReview').then(module=>({default:module.EditorialGpxReview}))) : null;
const gpxReviewHref=()=>editorialAdminHref()+'?vista=gpx';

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
  const params=new URLSearchParams(window.location.search);
  const review=Boolean(!media&&LazyGpxReview&&!params.has('tipo')&&!params.has('scheda')&&
    params.getAll('vista').length===1&&params.get('vista')==='gpx');
  const overview=media||review?null:readAdminOverviewView(window.location.search);
  const content = review && LazyGpxReview ? <Suspense fallback={<p role="status">Apertura revisione tracce…</p>}>
    <LazyGpxReview accountId={accountId}/>
  </Suspense> : media && LazyMedia ? <Suspense fallback={<p role="status">Apertura libreria media…</p>}>
    <LazyMedia workspaceNav={unifiedWorkspace} gymId={mediaView?.gymId}/>
  </Suspense> : overview ? <Suspense fallback={<p role="status">Apertura della console…</p>}>
    <LazyOverview key={overview} view={overview} accountId={accountId}/>
  </Suspense> : <OrganizationEditorialCms workspaceNav onSelectedName={setSelectedName}/>;
  // The console and private components stay behind the existing account check.
  const title=review?'Tracce da controllare':media?'Libreria Media':overview?pages[overview].title:selectedName??'Contenuti dell’Atlante';
  return <EditorialAdminConsole home={homeHref()} title={title}
    sectionTitle={!review&&!media&&!overview&&selectedName?'Contenuti':undefined}
    description={review?'Esamina le tracce con anomalie prima di approvarle.':overview?pages[overview].description:!media&&!selectedName?'Cerca una scheda e aprila per modificarla.':undefined}
    returnLink={mediaView?.gymId?{href:editorialAdminHref({kind:'gym',atlasId:mediaView.gymId}),label:'Torna alla gestione della scheda'}:undefined}
    navigation={[
      {id:'overview',href:adminOverviewHref('overview'),label:'Panoramica',current:overview==='overview'},
      {id:'claims',href:adminOverviewHref('claims'),label:'Riscatti',current:overview==='claims'},
      {id:'assignments',href:adminOverviewHref('assignments'),label:'Incarichi',current:overview==='assignments'},
      {id:'content',href:editorialAdminHref(),label:'Contenuti',current:!review&&!media&&!overview},
      ...(LazyGpxReview?[{id:'gpx' as const,href:gpxReviewHref(),label:'Tracce da controllare',current:review}]:[]),
      ...(LazyMedia?[{id:'media' as const,href:editorialMediaHref(),label:'Libreria Media',current:media}]:[]),
    ]}>
    {content}
  </EditorialAdminConsole>;
}
