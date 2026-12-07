import {lazy,Suspense,useEffect,useState} from 'react';
import {accountHref,useHash} from '../lib/accountRoute';
import {dossierManagementHref,DOSSIER_MANAGEMENT_ENABLED} from '../lib/editorialNavigation';
import {readMyAssignments,type MyAssignmentsLoad,type MyAssignmentsPage} from '../lib/myContentAssignments';
import {ClimbingContributionHistory} from './ClimbingContributionHistory';
import {EditorialWorkspaceShell} from './EditorialWorkspaceShell';
import {SiteHeader} from './SiteChrome';
import {GPX_CONTRIBUTION_ENABLED} from './gpxContributionApi';
import './MyContentAccount.css';

const AccountGpxSubmissions=lazy(()=>import('./AccountGpxSubmissions').then(m=>({default:m.AccountGpxSubmissions})));

const BASE=import.meta.env.BASE_URL;
const ASSIGNMENTS='#account/assegnazioni';
const CONTRIBUTIONS='#account/contributi';

export function myContentView(hash:string) {
  return hash===ASSIGNMENTS?'assignments':hash===CONTRIBUTIONS?'contributions':'overview';
}

function myContentNavigation(hash:string) {
  const links=[
    [accountHref.routes,'Panoramica'],[ASSIGNMENTS,'Schede assegnate'],[CONTRIBUTIONS,'Proposte e contributi'],
    [accountHref.saved('places'),'Luoghi salvati'],[accountHref.stats(),'Statistiche'],
  ] as const;
  return links.map(([href,label])=>({href,label,current:hash===href ||
    (href===accountHref.routes&&hash==='#uploads') ||
    (href===accountHref.saved('places')&&hash===accountHref.saved()) ||
    (href===accountHref.stats()&&hash==='#account/stats/routes')}));
}

export function MyContentAccountNav({managementOnly=false}:{managementOnly?:boolean}={}){
  const links=myContentNavigation(useHash()).filter(({href})=>!managementOnly||href===ASSIGNMENTS||href===CONTRIBUTIONS);
  return <nav className="cb-my-content__nav" aria-label="I miei contenuti">
    {links.map(({href,label,current})=><a key={href} href={href} aria-current={current?'page':undefined}>{label}</a>)}
  </nav>;
}

export function MyContentDesk({accountId,view}:{accountId:string;view:'assignments'|'contributions'}){
  const hash=useHash();
  return <><SiteHeader center={null}/>
    <EditorialWorkspaceShell context="I miei contenuti"
      title={view==='assignments'?'Schede assegnate':'Proposte e contributi'}
      navigation={myContentNavigation(hash)}
      actions={<a className="btn btn-light" href={accountHref.settings('profile')}>Impostazioni del profilo</a>}>
      <section className="ac cb-my-content__body" aria-label="Contenuti del tuo account">
        {view==='assignments'
          ? <MyContentAssignments accountId={accountId} heading={false}/>
          : <>
              {GPX_CONTRIBUTION_ENABLED&&<Suspense fallback={<p role="status">Caricamento delle tue tracce…</p>}>
                <AccountGpxSubmissions key={accountId} accountId={accountId}/>
              </Suspense>}
              <ClimbingContributionHistory userId={accountId}/>
            </>}
      </section>
    </EditorialWorkspaceShell>
  </>;
}

type ReadState={status:'loading'|'unavailable'}|{status:'ready';value:MyAssignmentsPage};
export function MyContentAssignments({accountId,load=readMyAssignments,managementEnabled=DOSSIER_MANAGEMENT_ENABLED,heading=true}:{accountId:string;load?:MyAssignmentsLoad;managementEnabled?:boolean;heading?:boolean}) {
  const [page,setPage]=useState(0);
  const [retry,setRetry]=useState(0);
  const [result,setResult]=useState<ReadState>({status:'loading'});
  useEffect(()=>{
    const c=new AbortController();
    void load(accountId,page,c.signal).then(value=>{
      if(!c.signal.aborted)setResult({status:'ready',value});
    }).catch(()=>{
      if(!c.signal.aborted)setResult({status:'unavailable'});
    });
    return()=>c.abort();
  },[accountId,load,page,retry]);
  const changePage=(next:number)=>{setResult({status:'loading'});setPage(next);};
  if(result.status==='loading')return <p role="status">Verifica delle schede assegnate…</p>;
  if(result.status==='unavailable')return <p role="alert">Schede assegnate non disponibili.{' '}
    <button type="button" onClick={()=>{setResult({status:'loading'});setRetry(v=>v+1);}}>Riprova</button></p>;
  if(result.status!=='ready')return null;
  const {items,hasNext}=result.value;
  return <>
    {heading&&<h2 className="ac-h2">Schede assegnate</h2>}
    <p>Queste schede sono affidate al tuo account. Le proposte e le bozze della singola scheda si gestiscono dal relativo editor, se disponibile.</p>
    {!items.length&&<p>Nessun incarico attivo in questa pagina.</p>}
    <ul className="cb-my-content__assignments">{items.map(row=><li key={row.id}>
      <a href={BASE+(row.kind==='gym'?'palestre/':'sezioni-cai/')+row.slug+'/'}>{row.displayName}</a>{' '}
      <small>{row.kind==='gym'?'Palestra':'CAI'} · Gestione scheda</small>
      {managementEnabled&&<a className="ac-btn soft" href={dossierManagementHref(row)}
        aria-label={'Gestisci scheda: '+row.displayName}>Gestisci scheda</a>}
    </li>)}</ul>
    {(page>0||hasNext)&&<nav aria-label="Pagine delle schede assegnate">
      <button type="button" disabled={!page} onClick={()=>changePage(page-1)}>Precedente</button>
      <span>Pagina {page+1}</span>
      <button type="button" disabled={!hasNext} onClick={()=>changePage(page+1)}>Successiva</button>
    </nav>}
  </>;
}
