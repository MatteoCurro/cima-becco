import {useEffect,useState} from 'react';
import {accountHref} from '../lib/accountRoute';
import type {AuthUser} from '../lib/auth';
import {readMyAssignments,type MyAssignmentsLoad,type MyAssignmentsPage} from '../lib/myContentAssignments';
import {SettingsProfile} from './SettingsProfile';
import {PublicProfileSettings} from './PublicProfileSettings';
import {ClimbingContributionHistory} from './ClimbingContributionHistory';
import {AccountCompleted} from './AccountCompleted';
import './MyContentAccount.css';

const BASE=import.meta.env.BASE_URL;
const SECTIONS=['Profilo','Schede assegnate','Bozze e contributi','Attività'] as const;
type Section=(typeof SECTIONS)[number];

/** Dormant prototype. Only the authenticated account parent may mount this workspace. */
export function MyContentAccount({user,loadMyAssignments=readMyAssignments}:{user:AuthUser|null;loadMyAssignments?:MyAssignmentsLoad}) {
  if (!user) return <p>Accedi per aprire i tuoi contenuti.</p>;
  return <Workspace key={user.id} user={user} loadMyAssignments={loadMyAssignments} />;
}

function Workspace({user,loadMyAssignments}:{user:AuthUser;loadMyAssignments:MyAssignmentsLoad}) {
  const [section,setSection]=useState<Section>('Profilo');
  const [draft,setDraft]=useState<string|null>(null);
  return <section className="cb-my-content" aria-labelledby="cb-my-content-heading">
    <h2 id="cb-my-content-heading">I miei contenuti</h2>
    <div className="cb-my-content__layout">
      <nav className="cb-my-content__nav" aria-label="Sezioni dei miei contenuti">
        {SECTIONS.map(label=><button type="button" key={label} aria-pressed={section===label}
          aria-controls="cb-my-content-body" onClick={()=>setSection(label)}>{label}</button>)}
      </nav>
      <section id="cb-my-content-body" className="cb-my-content__body" aria-label={section}>
        {section==='Profilo'&&<>
          <SettingsProfile user={user} draft={draft} onDraft={setDraft} />
          <PublicProfileSettings />
        </>}
        {section==='Schede assegnate'&&<Assignments accountId={user.id} load={loadMyAssignments}/>}
        {section==='Bozze e contributi'&&<>
          <p>Qui trovi le proposte sulle falesie. Le bozze di descrizione di un CAI o di una palestra si aprono dalla relativa scheda assegnata.</p>
          <ClimbingContributionHistory userId={user.id} />
        </>}
        {section==='Attività'&&<>
          <AccountCompleted userId={user.id} />
          <a href={BASE+accountHref.saved('places')}>Luoghi salvati</a>
        </>}
      </section>
    </div>
  </section>;
}

type ReadState={status:'loading'|'unavailable'}|{status:'ready';value:MyAssignmentsPage};
function Assignments({accountId,load}:{accountId:string;load:MyAssignmentsLoad}) {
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
    <p>Apri la scheda pubblica per trovare le azioni già consentite dal tuo incarico.</p>
    {!items.length&&<p>Nessun incarico attivo in questa pagina.</p>}
    <ul className="cb-my-content__assignments">{items.map(row=><li key={row.id}>
      <a href={BASE+(row.kind==='gym'?'palestre/':'sezioni-cai/')+row.slug+'/'}>{row.displayName}</a>{' '}
      <small>{row.role==='manager'?'Gestore':'Redattore'} · {row.kind==='gym'?'Palestra':'CAI'}</small>
    </li>)}</ul>
    {(page>0||hasNext)&&<nav aria-label="Pagine delle schede assegnate">
      <button type="button" disabled={!page} onClick={()=>changePage(page-1)}>Precedente</button>
      <span>Pagina {page+1}</span>
      <button type="button" disabled={!hasNext} onClick={()=>changePage(page+1)}>Successiva</button>
    </nav>}
  </>;
}
