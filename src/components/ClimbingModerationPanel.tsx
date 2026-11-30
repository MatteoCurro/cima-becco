import {useEffect,useState} from 'react';
import {loadCuratedClimbing} from '../lib/climbingCurated';
import {ClimbingProposalDiff,ClimbingVersionDiff} from './ClimbingRevisionDiff';
import {ClimbingIdentityModerationPanel} from './ClimbingIdentityModerationPanel';
import {readClimbingReviewQueue,reviewClimbingContribution,readClimbingEntityRevisions,
  revertClimbingEntity,readClimbingState,type ClimbingProposal} from '../lib/climbingContributions';
import './climbingContributions.css';

export function ClimbingModerationPanel({enabled}:{enabled:boolean}){
 const [rows,setRows]=useState<ClimbingProposal[]>([]);
 const [busy,setBusy]=useState<string|null>(null);
 const [note,setNote]=useState<Record<string,string>>({});
 const [confirmed,setConfirmed]=useState<Record<string,boolean>>({});
 const [expanded,setExpanded]=useState<string|null>(null);
 const [revisions,setRevisions]=useState<{
   version:number;change_type:string;created_at:string;reason:string|null;
   previous_facts:Record<string,unknown>;next_facts:Record<string,unknown>
 }[]>([]);
 const [diffId,setDiffId]=useState<string|null>(null);
 const [comparison,setComparison]=useState<Record<string,unknown>>({});
 const [currentVersion,setCurrentVersion]=useState(0);
 const [error,setError]=useState('');
 const [loaded,setLoaded]=useState(false);
 const reload=()=>{setLoaded(false);setError('');
   void readClimbingReviewQueue().then(setRows)
     .catch(()=>setError('Moderazione non disponibile.'))
     .finally(()=>setLoaded(true));
 };
 useEffect(()=>{if(enabled)reload();},[enabled]);
 if(!enabled)return null;
 const compare=async(item:ClimbingProposal)=>{
   if(diffId===item.id){setDiffId(null);return;}
   setDiffId(item.id);setError('');setComparison({});
   try{
     const [catalog,overlay]=await Promise.all([
       loadCuratedClimbing().catch(()=>null),readClimbingState(item.entity_id),
     ]);
     const source=catalog?.records.find(row=>row.id===item.entity_id);
     setCurrentVersion(overlay?.version??0);
     setComparison({...source,...(overlay?.facts??{})});
   }catch{setError('Confronto non disponibile. Ricarica la scheda prima di decidere.');}
 };
 const decision=async(item:ClimbingProposal,result:'approved'|'rejected')=>{
   if(busy)return;setError('');
   const reason=note[item.id]?.trim()||'';
   if(reason.length<20){setError('Motiva la decisione con almeno 20 caratteri.');return;}
   if(result==='approved'&&!confirmed[item.id]){
     setError('Verifica fonti e identità prima di approvare.');return;
   }
   setBusy(item.id);
   try{
     await reviewClimbingContribution(item.id,result,reason);reload();
   }catch(e){setError(e instanceof Error?e.message:'Impossibile revisionare la proposta.');}
   finally{setBusy(null);}
 };
 const openHistory=async(item:ClimbingProposal)=>{
   setExpanded(expanded===item.id?null:item.id);setRevisions([]);
   if(expanded!==item.id){
     try{
       const data=await readClimbingEntityRevisions(item.entity_id);
       setRevisions(data);
     }catch{setError('Storico revisioni non disponibile.');}
   }
 };
 const revert=async(item:ClimbingProposal,target:number)=>{
   if(!confirmed[item.id]||busy)return;
   const why=note[item.id]?.trim()||'';
   if(why.length<20){setError('Motivazione del ripristino troppo breve.');return;}
   setBusy(item.id);
   try{
     await revertClimbingEntity(item.entity_id,target,why);
     setError('Versione ripristinata: la nuova revisione è stata registrata.');
     await openHistory(item);
   }catch(e){setError(e instanceof Error?e.message:'Ripristino non riuscito.');}
   finally{setBusy(null);}
 };
 return <section className="cb-community-moderation" aria-label="Moderazione proposte falesie">
  <h2>Revisioni falesie · amministrazione</h2>
  <p>Controlla fonte, soggetto e coordinate: un’approvazione genera un fatto
    community versionato, non modifica il manifest G1. Solo i ruoli autorizzati
    sul server possono approvare o ripristinare.</p>
  <button type="button" onClick={reload}>Aggiorna proposte</button>
  {!loaded&&<p role="status">Caricamento…</p>}
  {error&&<p role="status" className="cb-climb-collaboration-error">{error}</p>}
  {loaded&&!rows.length&&<p>Nessuna proposta in attesa di revisione.</p>}
  <ol>{rows.map(item=><li key={item.id}>
    <strong>{item.action==='claim'?'Riscatto tracciatore':
      item.action==='create'?'Nuova entità':'Correzione'} · {item.entity_kind}</strong>
    <small>{item.entity_id} · utente {item.author_id||'account cancellato'} ·
      {' '}{new Date(item.created_at).toLocaleString('it-IT')}</small>
    <button type="button" aria-expanded={diffId===item.id}
      onClick={()=>void compare(item)}>{diffId===item.id?'Nascondi confronto':'Confronta modifiche'}</button>
    {diffId===item.id&&<section aria-label="Confronto modifica prima e dopo">
      <small>Base: versione approvata {currentVersion} ·
        {' '}proposta dalla versione {item.base_version}</small>
      {currentVersion!==item.base_version&&item.action!=='claim'&&<p role="alert">
        La versione è cambiata. Non approvare senza riconciliare il conflitto.
      </p>}
      <ClimbingProposalDiff current={comparison} patch={item.patch}/>
    </section>}
    <p>{item.note||'Nessuna nota.'}</p>
    {item.source_url&&<a href={item.source_url} target="_blank" rel="noopener noreferrer">
      Apri la fonte della proposta</a>}
    <label>Motivazione decisione / ripristino
      <textarea value={note[item.id]??''} maxLength={1600} rows={2}
        onChange={event=>setNote(old=>({...old,[item.id]:event.target.value}))}/>
    </label>
    <label className="cb-community-moderation-check">
      <input type="checkbox" checked={confirmed[item.id]??false}
        onChange={event=>setConfirmed(old=>({...old,[item.id]:event.target.checked}))}/>
      Ho verificato la fonte e l’identità della falesia, del settore o della via.
    </label>
    <div className="cb-community-moderation-actions">
      <button type="button" disabled={busy!==null}
        onClick={()=>void decision(item,'approved')}>Approva</button>
      <button type="button" disabled={busy!==null}
        onClick={()=>void decision(item,'rejected')}>Non accogliere</button>
      <button type="button" disabled={busy!==null}
        onClick={()=>void openHistory(item)}>Versioni / ripristino</button>
    </div>
    {expanded===item.id&&<div className="cb-community-revision-log">
      {revisions.length===0&&<p>Nessuna revisione approvata precedente.</p>}
      {revisions.map(rev=><div key={rev.version}>
        <strong>v{rev.version} · {rev.change_type} ·
          {' '}{new Date(rev.created_at).toLocaleDateString('it-IT')}</strong>
        {rev.reason&&<small>Nota: {rev.reason}</small>}
        <ClimbingVersionDiff before={rev.previous_facts} after={rev.next_facts}/>
        <button type="button" disabled={busy!==null||!confirmed[item.id]}
          onClick={()=>void revert(item,rev.version)}>Ripristina questa versione</button>
      </div>)}
      <button type="button" disabled={busy!==null||!confirmed[item.id]}
        onClick={()=>void revert(item,0)}>Ripristina i dati originali (v0)</button>
    </div>}
  </li>)}</ol>
  <ClimbingIdentityModerationPanel enabled={enabled}/>
 </section>;
}
