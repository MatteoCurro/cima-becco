import {useEffect,useRef,useState,type FormEvent} from 'react';
import {type ClaimScope} from '../lib/organizationClaimRequest';
import {readCanonicalDescription,publishCanonicalDescription,type DescriptionState} from '../lib/organizationCanonicalDescription';
import {EditorialField} from './EditorialFields';

export function OrganizationCanonicalDescription({kind,atlasId,accountId}:ClaimScope&{accountId:string}){
 const scope={kind,atlasId},active=useRef<AbortController|null>(null),inFlight=useRef(false);
 const [snapshot,setSnapshot]=useState<DescriptionState|null>(null),[draft,setDraft]=useState('');
 const [loaded,setLoaded]=useState(false),[busy,setBusy]=useState(false),[stale,setStale]=useState(false),[message,setMessage]=useState('');
 useEffect(()=>{
  const controller=new AbortController();active.current=controller;setSnapshot(null);setDraft('');setLoaded(false);setMessage('');setStale(false);
  void readCanonicalDescription({kind,atlasId},accountId,controller.signal).then(result=>{
   if(!controller.signal.aborted){setSnapshot(result);setDraft(result?.description??'');}
  }).catch(()=>{if(!controller.signal.aborted)setMessage('Descrizione non disponibile. Riprova.');})
   .finally(()=>{if(!controller.signal.aborted)setLoaded(true);});
  return()=>controller.abort();
 },[kind,atlasId,accountId]);
 async function reload(){
  const c=active.current;if(!c||inFlight.current)return;inFlight.current=true;setBusy(true);
  try{
   const next=await readCanonicalDescription(scope,accountId,c.signal);
   if(c.signal.aborted)return;
   if(!next||(snapshot&&next.assignment!==snapshot.assignment)){setSnapshot(null);setMessage('Incarico non più attivo. Il tuo testo resta nel modulo.');return;}
   setSnapshot(next);
   if(!stale)setDraft(next.description);
   setStale(false);setMessage(stale?'Versione attuale aggiornata. Confrontala con il testo prima di pubblicare.':'');
  }catch{if(!c.signal.aborted)setMessage('Impossibile aggiornare la versione.');}
  finally{inFlight.current=false;if(!c.signal.aborted)setBusy(false);}
 }
 async function publish(event:FormEvent){
  event.preventDefault();const c=active.current;
  if(!c||!snapshot||snapshot.state!=='ready'||stale||inFlight.current||!draft.trim()||draft.length>2000||draft.trim()===snapshot.description.trim())return;
  inFlight.current=true;setBusy(true);setMessage('');
  try{
   const result=await publishCanonicalDescription(scope,accountId,snapshot,draft,c.signal);
   if(c.signal.aborted)return;
   if(result.type==='published'){setSnapshot(result.snapshot);setDraft(result.snapshot.description);setMessage(result.snapshot.state==='queued'?'Modifica salvata e in coda di pubblicazione. Non richiede approvazione.':'Nessuna modifica da pubblicare.');}
   else if(result.type==='stale'){setStale(true);setMessage('La scheda è cambiata. Il tuo testo è intatto: aggiorna la versione prima di pubblicare.');}
   else if(result.type==='denied'){setSnapshot(null);setMessage('Incarico non più attivo.');}
   else setMessage('Pubblicazione non confermata. Il testo resta nel modulo.');
  }catch{if(!c.signal.aborted)setMessage('Pubblicazione non confermata. Il testo resta nel modulo.');}
  finally{inFlight.current=false;if(!c.signal.aborted)setBusy(false);}
 }
 if(!loaded)return <p role="status">Verifica della descrizione in corso…</p>;
 return <section className="cb-organization-claim cb-private-board" aria-label="Descrizione pubblica della scheda">
  <h3>Descrizione pubblica</h3>
  <p>Modifica il testo principale della scheda. Pubblica senza passare dalla redazione; la versione precedente resta nello storico.</p>
  {message&&<p role="status">{message}</p>}
  {snapshot?.state==='queued'&&<p role="status">La scheda ha una pubblicazione in corso. Controlla dopo il rilascio del sito.</p>}
  {snapshot?.state==='busy'&&<p role="status">Il sito è in aggiornamento. Riprova tra poco.</p>}
  {snapshot?.state==='blocked'&&<p role="status">La redazione ha modifiche non ancora pubblicate. La descrizione non verrà sovrascritta; riprova dopo il rilascio.</p>}
  {!snapshot&&!message&&<p role="status">Descrizione non disponibile per questo incarico.</p>}
  {(snapshot||draft)&&<form onSubmit={publish}>
   <EditorialField field="description" label="Testo della scheda" rows={8} required value={draft} disabled={busy||snapshot?.state!=='ready'} onChange={setDraft}/>
   {snapshot?.state==='ready'&&<button className="btn btn-accent" type="submit" disabled={busy||stale||!draft.trim()||draft.length>2000||draft.trim()===snapshot.description.trim()}>{busy?'Pubblicazione…':'Pubblica'}</button>}
   {snapshot?.state==='ready'&&draft!==snapshot.description&&<details open={stale}><summary>Versione pubblicata attuale</summary><p>{snapshot.description}</p></details>}
  </form>}
  {(!snapshot||stale||snapshot.state!=='ready')&&<button className="btn btn-light" type="button" disabled={busy} onClick={()=>void reload()}>Aggiorna stato e versione</button>}
 </section>;
}
