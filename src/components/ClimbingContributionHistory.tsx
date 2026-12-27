import {useEffect,useMemo,useState} from 'react';
import {loadCuratedClimbing,type CuratedClimbingRow} from '../lib/climbingCurated';
import {buildClimbingPermalinks} from '../lib/climbingPermalinks.mjs';
import {readApprovedClimbingCredits,readMyClimbingProposals,
  type ClimbingCredit,type ClimbingProposal} from '../lib/climbingContributions';

const actionName={edit:'Correzione',create:'Nuovo elemento',claim:'Rivendicazione tracciatore'};
export function ClimbingContributionHistory({userId,publicOnly=false}:{
 userId:string;publicOnly?:boolean
}){
 const [proposals,setProposals]=useState<ClimbingProposal[]>([]);
 const [credits,setCredits]=useState<ClimbingCredit[]>([]);
 const [catalog,setCatalog]=useState<CuratedClimbingRow[]>([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState('');
 useEffect(()=>{
   let active=true;setLoading(true);setError('');
   void Promise.all([
     publicOnly?Promise.resolve([]):readMyClimbingProposals(userId),
     readApprovedClimbingCredits(userId),loadCuratedClimbing().catch(()=>null),
   ]).then(([all,approved,dataset])=>{
     if(!active)return;
     setProposals(all);setCredits(approved);setCatalog(dataset?.records??[]);
   }).catch(()=>{if(active)setError('Contributi al momento non disponibili.');})
     .finally(()=>{if(active)setLoading(false);});
   return()=>{active=false;};
 },[userId,publicOnly]);
 const byId=useMemo(()=>new Map(catalog.map(x=>[x.id,x])),[catalog]);
 const links=useMemo(()=>buildClimbingPermalinks(catalog),[catalog]);
 const entityUrl=(id:string)=>id.startsWith('community:site:')?
   '/falesie/?community='+encodeURIComponent(id):links.byRecord.get(id)?.path||'/falesie/';
 // Use the canonical source name when possible; never claim a draft is a G1 entity.
 const displayTitle=(id:string)=>byId.get(id)?.name||
   (id.startsWith('community:')?'Nuova scheda community':id.replace(/^cragguide:/,''));
 const accepted=proposals.filter(x=>x.status==='approved').length;
 const pending=proposals.filter(x=>x.status==='pending').length;
 return <section className="cb-community-activity" aria-label="Modifiche alle falesie">
  <h2>{publicOnly?'Contributi alle falesie':'Le mie modifiche alle falesie'}</h2>
  {!publicOnly&&<p>Ogni proposta conserva il suo autore, la motivazione e la versione.
    I contributi sono pubblici e distinguibili dai dati ufficiali.</p>}
  {loading&&<p role="status">Caricamento delle modifiche…</p>}
  {error&&<p role="alert">{error}</p>}
  {!loading&&!publicOnly&&<p className="cb-community-activity-summary">
    {proposals.length} proposte · {accepted} approvate · {pending} da revisionare
  </p>}
  {!loading&&!error&&!publicOnly&&credits.some(credit=>credit.action==='edit')&&<p><strong>OCCHIO DI LINCE</strong> · Hai contribuito a migliorare l’Atlante con almeno una modifica approvata. Il riconoscimento è separato dal diario personale.</p>}
  {!loading&&publicOnly&&!credits.length&&<p>Nessun contributo pubblico approvato.</p>}
  {!loading&&!publicOnly&&!proposals.length&&<p>Non hai ancora proposto correzioni.</p>}
  {publicOnly?<ol>{credits.map(item=><li key={item.contribution_id}>
    <a href={entityUrl(item.entity_id)}>{displayTitle(item.entity_id)}</a>
    <small>{actionName[item.action]} · {new Date(item.created_at).toLocaleDateString('it-IT')}
      {item.version!=null?' · versione '+item.version:''}</small>
  </li>)}</ol>:
  <ol>{proposals.map(item=><li key={item.id}>
    <a href={entityUrl(item.entity_id)}>{displayTitle(item.entity_id)}</a>
    <small>{actionName[item.action]} · {new Date(item.created_at).toLocaleDateString('it-IT')}
      {' · '}<strong>{item.status==='approved'?'Pubblicata':
      item.status==='pending'?'In revisione':item.status==='rejected'?'Non accolta':'Superata'}</strong></small>
    {item.action!=='claim'&&<small>Campi:
      {' '}{Object.keys(item.patch).filter(k=>k!=='parentId').join(', ')}</small>}
    {item.review_note&&<small>Risposta del revisore: {item.review_note}</small>}
  </li>)}</ol>}
 </section>;
}
