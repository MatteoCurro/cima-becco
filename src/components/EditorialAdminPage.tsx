import {atlasV2PreviewAvailable,atlasV2PreviewEnabled,atlasV2PreviewReadOnly} from '../lib/atlasV2Cms';
import { lazy, Suspense, useEffect, useState } from 'react';
import { useAuthUser } from '../lib/auth';
import { COMMUNITY_ACCOUNTS_READY } from '../lib/communityAccess';
import { homeHref } from '../lib/navigation';
import { isEditorialAdmin } from '../lib/editorialCms';
import {EDITORIAL_CATALOG_CATEGORIES,type EditorialCatalogCategory} from '../lib/editorialCatalogRegistry.mjs';
import {readCatalogCategory,publicCatalogHref} from '../lib/editorialPublicCatalog';
import {PublicEditorialCatalog} from './PublicEditorialCatalog';
import {AtlasV2DatabaseCatalog} from './AtlasV2DatabaseCatalog';
import {readGenericEditorialScope} from '../lib/canonicalAtlasCms';
import {CanonicalAtlasEditor} from './CanonicalAtlasEditor';
import {ClimbingModerationPanel} from './ClimbingModerationPanel';
import {CommunitySocialModeration} from './CommunitySocialModeration';
import {CommunityPhotoModeration} from './CommunityPhotoModeration';
import {ClimbingPhotoModeration} from './ClimbingPhotoModeration';
import {ClimbingTopoModeration} from './ClimbingTopoModeration';
import { AuthModal } from './AuthModal';
import { OrganizationEditorialCms } from './OrganizationEditorialCms';
import { EditorialWorkspaceShell } from './EditorialWorkspaceShell';
import { EditorialAdminConsole } from './EditorialAdminConsole';
import { SiteHeader } from './SiteChrome';
import {editorialAdminHref,readAtlasEditorialDestination} from '../lib/editorialNavigation';
import {adminOverviewHref,readAdminOverviewView} from '../lib/editorialAdminOverview';
import type {ReactNode} from 'react';
import {EDITORIAL_MEDIA_ENABLED,editorialMediaHref,readEditorialMediaView} from '../lib/editorialMediaNavigation';

const editorEnabled = import.meta.env.VITE_EDITORIAL_ADMIN_ENABLED === 'true';

const unifiedWorkspace = import.meta.env.VITE_EDITORIAL_ADMIN_WORKSPACE_ENABLED === 'true';

const LazyDrafts=lazy(()=>import('./AtlasV2DraftWorkspace').then(module=>({default:module.AtlasV2DraftWorkspace})));
const LazyItineraries=lazy(()=>import('./AtlasV2ItineraryIntake').then(module=>({default:module.AtlasV2ItineraryIntake})));
const LazyUsers=lazy(()=>import('./EditorialAdminUsers').then(module=>({default:module.EditorialAdminUsers})));
const LazyOverview=lazy(()=>import('./EditorialAdminOverview').then(module=>({default:module.EditorialAdminOverview})));
const pages={
  overview:{title:'Panoramica',description:'Rivedi le richieste in attesa e lo stato delle schede che gestisci.'},
  claims:{title:'Richieste di riscatto',description:'Esamina le richieste di accesso delle palestre e delle sezioni CAI.'},
  assignments:{title:'Incarichi',description:'Controlla chi può gestire una scheda e quando scade l’incarico.'},
} as const;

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

  const search=window.location.search;
  const users=atlasV2PreviewAvailable()&&new URLSearchParams(search).get('vista')==='utenti';
  const usersHref=editorialAdminHref()+'?vista=utenti';
  const itineraries=atlasV2PreviewAvailable()&&new URLSearchParams(search).get('vista')==='itinerari';
  const itinerariesHref=editorialAdminHref()+'?vista=itinerari&anteprima=v2';
  const drafts=atlasV2PreviewAvailable()&&new URLSearchParams(search).get('vista')==='bozze';
  const draftsHref=editorialAdminHref()+'?vista=bozze&anteprima=v2';
  const destination=readAtlasEditorialDestination(search);
  const requestedCategory=readCatalogCategory(search);
  const generic=readGenericEditorialScope(search);
  const catalogKind=destination.mode==='target'?destination.scope.kind:requestedCategory??'cai';
  const moderation=new URLSearchParams(search).get('vista')==='moderazione'&&destination.mode==='catalog';
  const moderationHref=editorialAdminHref()+'?vista=moderazione';
  const categories=Object.keys(EDITORIAL_CATALOG_CATEGORIES) as EditorialCatalogCategory[];
  const mediaView=LazyMedia?readEditorialMediaView(search):null;
  const media=mediaView!==null;
  const overview=drafts||itineraries||users||media||moderation?null:readAdminOverviewView(search)??(destination.mode==='catalog'&&!requestedCategory&&!search?'overview':null);
  const content = drafts?<Suspense fallback={<p role="status">Apertura bozze…</p>}><LazyDrafts/></Suspense>:itineraries?<Suspense fallback={<p role="status">Apertura itinerari…</p>}><LazyItineraries/></Suspense>:users?<Suspense fallback={<p role="status">Apertura utenti…</p>}><LazyUsers/></Suspense>:media && LazyMedia ? <Suspense fallback={<p role="status">Apertura libreria media…</p>}>
    <LazyMedia workspaceNav={unifiedWorkspace} gymId={mediaView?.gymId}/>
  </Suspense> : overview ? <Suspense fallback={<p role="status">Apertura della console…</p>}>
    <LazyOverview key={overview} view={overview} accountId={accountId}/>
  </Suspense> : moderation?<><ClimbingModerationPanel enabled={true}/><CommunitySocialModeration/><CommunityPhotoModeration/><ClimbingPhotoModeration/><ClimbingTopoModeration/></>:
    generic?<CanonicalAtlasEditor key={generic.kind+':'+generic.id} scope={generic} onSelectedName={setSelectedName}/>:
    destination.mode==='catalog'&&requestedCategory?
      atlasV2PreviewEnabled()?<AtlasV2DatabaseCatalog key={requestedCategory} category={requestedCategory}/>:<PublicEditorialCatalog key={requestedCategory} category={requestedCategory}/>:
      <OrganizationEditorialCms workspaceNav onSelectedName={setSelectedName}/>;
  // The console and private components stay behind the existing account check.
  const title=drafts?'Bozze dell’atlante':itineraries?'Itinerari · revisione privata':users?'Utenti':media?'Libreria Media':moderation?'Moderazione falesie':overview?pages[overview].title:selectedName??EDITORIAL_CATALOG_CATEGORIES[catalogKind].label;
  return <EditorialAdminConsole home={homeHref()} title={title}
    sectionTitle={!drafts&&!itineraries&&!users&&!media&&!overview&&!moderation&&selectedName?EDITORIAL_CATALOG_CATEGORIES[catalogKind].label:undefined}
    description={overview?pages[overview].description:undefined}
    returnLink={mediaView?.gymId?{href:editorialAdminHref({kind:'gym',atlasId:mediaView.gymId}),label:'Torna alla gestione della scheda'}:undefined}
    navigation={[
      {id:'overview',href:adminOverviewHref('overview'),label:'Panoramica',current:overview==='overview'},
      {id:'claims',href:adminOverviewHref('claims'),label:'Riscatti',current:overview==='claims'},
      {id:'assignments',href:adminOverviewHref('assignments'),label:'Incarichi',current:overview==='assignments'},
      ...(atlasV2PreviewAvailable()?[{id:'users' as const,href:usersHref,label:'Utenti',current:users}]:[]),
      ...(atlasV2PreviewAvailable()?[{id:'drafts' as const,href:draftsHref,label:'Bozze e alpinisti',current:drafts}]:[]),
      ...(atlasV2PreviewAvailable()?[{id:'itineraries' as const,href:itinerariesHref,label:'Itinerari',current:itineraries}]:[]),
      ...categories.map(kind=>({id:kind,href:publicCatalogHref(kind),label:EDITORIAL_CATALOG_CATEGORIES[kind].label,current:!drafts&&!itineraries&&!users&&!media&&!overview&&!moderation&&catalogKind===kind})),
      {id:'moderation',href:moderationHref,label:'Moderazione',current:moderation},
      ...(LazyMedia?[{id:'media' as const,href:editorialMediaHref(),label:'Libreria Media',current:media}]:[]),
    ]}>
    {atlasV2PreviewAvailable()&&atlasV2PreviewReadOnly()&&!media&&!moderation&&overview!=='claims'&&overview!=='assignments'&&<p className="cb-editorial-workspace__bar">{atlasV2PreviewEnabled()?<strong>{itineraries?'Revisione privata itinerari · pubblicazione disabilitata':'CMS v2 · salvataggi privati, pubblicazione separata'}</strong>:<><strong>Archivio di compatibilità</strong><a className="btn btn-light" href={adminOverviewHref('overview')}>Torna al CMS</a></>}</p>}
    {content}
  </EditorialAdminConsole>;
}
