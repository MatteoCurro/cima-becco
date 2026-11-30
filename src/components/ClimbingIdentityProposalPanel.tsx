import {useMemo,useState} from 'react';
import {useAuthUser} from '../lib/auth';
import type {ClimbingState} from '../lib/climbingContributions';
import type {CuratedClimbingCatalog} from '../lib/climbingCurated';
import {findPotentialClimbingDuplicates} from '../lib/climbingDuplicateCheck';
import {preflightClimbingIdentityMerge} from '../lib/climbingIdentityMerge';
import {submitClimbingIdentityMerge} from '../lib/climbingIdentityService';
import {buildClimbingPermalinks} from '../lib/climbingPermalinks.mjs';
import './climbingContributions.css';

type Links=ReturnType<typeof buildClimbingPermalinks>;
export function ClimbingIdentityProposalPanel({state,catalog,links,onSignIn}:{
  state:ClimbingState;catalog:CuratedClimbingCatalog;links:Links;
  onSignIn:()=>void;
}){
  const user=useAuthUser();
  const [open,setOpen]=useState(false);
  const [search,setSearch]=useState('');
  const [targetId,setTargetId]=useState('');
  const [evidence,setEvidence]=useState('');
  const [reason,setReason]=useState('');
  const [ack,setAck]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const subjects=useMemo(()=>catalog.records
    .filter(r=>r.kind===state.entity_kind).map(r=>({
      id:r.id,kind:r.kind,name:r.name,parentId:r.parentId,
      point:r.point?{lat:r.point.lat,lng:r.point.lon}:null,
      href:links.byRecord.get(r.id)?.path,
    })),[catalog.records,links,state.entity_kind]);
  const candidates=useMemo(()=>{
    const name=String(state.facts.name??'');
    const point=typeof state.facts.latitude==='number'&&
      typeof state.facts.longitude==='number'
      ?{lat:state.facts.latitude,lng:state.facts.longitude}:null;
    const matches=findPotentialClimbingDuplicates({
      name,kind:state.entity_kind,point,
      parentId:typeof state.facts.parentId==='string'
        ?state.facts.parentId:null,
    },subjects,10);
    const ids=new Set(matches.map(m=>m.subject.id));
    const q=search.trim().toLocaleLowerCase('it-IT');
    const searched=q?subjects.filter(s=>s.name.toLocaleLowerCase('it-IT').includes(q))
      .filter(s=>!ids.has(s.id)).slice(0,8):[];
    return [...matches.map(m=>m.subject),...searched];
  },[state,subjects,search]);
  const preview=useMemo(()=>targetId?preflightClimbingIdentityMerge({
    sourceId:state.entity_id,targetId,kind:state.entity_kind,
    catalog:catalog.records,states:[state],currentMerges:[],
    canonicalPath:id=>links.byRecord.get(id)?.path??null,
  }):null,[state,targetId,catalog.records,links]);
  const submit=async()=>{
    if(!user){onSignIn();return;}
    if(!targetId||!preview?.canPropose||!ack||busy)return;
    const url=evidence.trim(),why=reason.trim();
    if(!/^https:\/\/[^\s]+$/.test(url)||why.length<30){
      setError('Serve una fonte HTTPS e una motivazione verificabile di almeno 30 caratteri.');
      return;
    }
    setBusy(true);setError('');setMessage('');
    try{
      await submitClimbingIdentityMerge({
        sourceId:state.entity_id,targetId,kind:state.entity_kind,
        evidenceUrl:url,reason:why,sourceVersion:state.version,
      });
      setMessage('Proposta di identità inviata. La scheda non cambia finché non viene revisionata.');
      setOpen(false);setAck(false);setReason('');setEvidence('');
    }catch(e){setError(e instanceof Error?e.message:'Proposta non salvata.');}
    finally{setBusy(false);}
  };
  return <section className="cb-climb-identity-proposal cb-climb-detail-section"
    aria-label="Riconciliazione identità della falesia">
    <strong>Questa scheda è già presente nell’atlante?</strong>
    <p>Segnala un possibile doppione senza cancellare la scheda, i contributi
      o i dati personali. L’identità verrà confrontata con il catalogo G1;
      nomi e coordinate simili non bastano per approvarla.</p>
    <button type="button" aria-expanded={open} onClick={()=>{
      if(!user){onSignIn();return;}
      setOpen(v=>!v);setError('');setMessage('');
    }}>{open?'Chiudi segnalazione':'Segnala un possibile doppione'}</button>
    {open&&<div className="cb-climb-identity-form">
      <label>Cerca una falesia già censita
        <input type="search" value={search} onChange={event=>{
          setSearch(event.target.value);setTargetId('');setAck(false);
        }} placeholder="Nome della falesia G1…"/>
      </label>
      <p className="cb-climb-detail-footnote">Le proposte sono candidate da
        verificare; seleziona l’identità canonica precisa.</p>
      {candidates.length?<div className="cb-climb-identity-candidates" role="group"
        aria-label="Possibili identità canoniche">
        {candidates.map(item=><label key={item.id}>
          <input type="radio" name={'identity-target-'+state.entity_id}
            checked={targetId===item.id}
            onChange={()=>{setTargetId(item.id);setAck(false);}}/>
          <span>{item.name}</span>
          {item.href&&<a href={item.href} target="_blank" rel="noopener noreferrer"
            onClick={event=>event.stopPropagation()}>Apri scheda</a>}
        </label>)}
      </div>:<p>Nessun candidato trovato. Inserisci un nome diverso oppure
        non proporre una fusione.</p>}
      {preview&&<div className="cb-climb-identity-preview" aria-label="Anteprima non distruttiva">
        <h3>Anteprima · nessuna modifica applicata</h3>
        <p><strong>Origine:</strong> {preview.sourceName} · revisione
          {' '}v{preview.sourceVersion} · {state.entity_id}</p>
        <p><strong>Destinazione:</strong> {preview.targetName}
          {' '}· {preview.targetPath}</p>
        {preview.blockers.map(b=><p role="alert" key={b}>{b}</p>)}
        {preview.warnings.map(w=><small key={w}>{w}</small>)}
        <p>Foto, vie collegate, cronologia e spunte non vengono trasferite.
          Il server bloccherà un’unione con dipendenze non risolte.</p>
      </div>}
      <label>Fonte HTTPS che prova la stessa identità
        <input type="url" required maxLength={700} value={evidence}
          onChange={event=>setEvidence(event.target.value)}
          placeholder="https://..."/></label>
      <label>Motivazione e riscontri
        <textarea rows={3} minLength={30} maxLength={1600}
          value={reason} onChange={event=>setReason(event.target.value)}
          placeholder="Descrivi le due schede e la prova che rappresentano lo stesso luogo."/>
      </label>
      <label className="cb-community-moderation-check">
        <input type="checkbox" checked={ack} onChange={e=>setAck(e.target.checked)}/>
        Ho confrontato le due schede: chiedo solo una revisione, non un merge automatico.
      </label>
      <button type="button" disabled={busy||!ack||!preview?.canPropose}
        onClick={()=>void submit()}>{busy?'Invio…':'Invia proposta di riconciliazione'}</button>
    </div>}
    {error&&<p role="alert" className="cb-climb-collaboration-error">{error}</p>}
    {message&&<p role="status" className="cb-climb-collaboration-ok">{message}</p>}
  </section>;
}
