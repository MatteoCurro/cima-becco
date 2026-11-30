import {useEffect,useMemo,useState} from 'react';
import {loadCuratedClimbing,type CuratedClimbingCatalog} from '../lib/climbingCurated';
import {buildClimbingPermalinks} from '../lib/climbingPermalinks.mjs';
import {ClimbingVersionDiff} from './ClimbingRevisionDiff';
import {preflightClimbingIdentityMerge,type ClimbingIdentityMerge,
  type ClimbingIdentityAudit} from '../lib/climbingIdentityMerge';
import {listClimbingIdentityMergeQueue,listReviewedClimbingIdentityMerges,
  listReviewedCommunityIdentityStates,listClimbingIdentityMergeEvents,
  reviewClimbingIdentityMerge,revertClimbingIdentityMerge} from '../lib/climbingIdentityService';
import type {ClimbingState} from '../lib/climbingContributions';
import './climbingContributions.css';

const COMPARED_IDENTITY_FIELDS=['name','gradeReported','gradeSystemReported',
  'lengthReportedM','boltsCountReported','pitchesReported','rockTypeReported',
  'boltingTypeReported','orientationReported','accessReported',
  'orientation','routeDescription'] as const;
const comparableFacts=(facts:Record<string,unknown>):Record<string,unknown>=>
  Object.fromEntries(COMPARED_IDENTITY_FIELDS.filter(key=>facts[key]!=null)
    .map(key=>[key,facts[key]]));

export function ClimbingIdentityModerationPanel({enabled}:{enabled:boolean}){
  const [pending,setPending]=useState<ClimbingIdentityMerge[]>([]);
  const [history,setHistory]=useState<ClimbingIdentityMerge[]>([]);
  const [states,setStates]=useState<ClimbingState[]>([]);
  const [catalog,setCatalog]=useState<CuratedClimbingCatalog|null>(null);
  const [note,setNote]=useState<Record<string,string>>({});
  const [verified,setVerified]=useState<Record<string,boolean>>({});
  const [events,setEvents]=useState<Record<string,ClimbingIdentityAudit[]>>({});
  const [open,setOpen]=useState<string|null>(null);
  const [busy,setBusy]=useState<string|null>(null);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const [success,setSuccess]=useState('');
  const links=useMemo(()=>buildClimbingPermalinks(catalog?.records??[]),
    [catalog?.records]);
  const reload=async()=>{
    setLoading(true);setError('');setSuccess('');
    try{
      const [queue,reviewed,community,curated]=await Promise.all([
        listClimbingIdentityMergeQueue(),listReviewedClimbingIdentityMerges(),
        listReviewedCommunityIdentityStates(),loadCuratedClimbing(),
      ]);
      setPending(queue);setHistory(reviewed);setStates(community);
      setCatalog(curated);
    }catch{setError('Non è possibile leggere tutte le identità: il merge è disabilitato.');
      setCatalog(null);setStates([]);
    }finally{setLoading(false);}
  };
  useEffect(()=>{if(enabled)void reload();},[enabled]);
  if(!enabled)return null;
  const preview=(merge:ClimbingIdentityMerge)=>{
    if(!catalog)return null;
    return preflightClimbingIdentityMerge({
      sourceId:merge.source_id,targetId:merge.target_id,
      kind:merge.entity_kind,catalog:catalog.records,
      states,currentMerges:[...pending,...history].filter(m=>
        m.id!==merge.id&&['pending','approved'].includes(m.status)),
      canonicalPath:id=>links.byRecord.get(id)?.path??null,
    });
  };
  const act=async(item:ClimbingIdentityMerge,decision:'approved'|'rejected'|'reverted')=>{
    if(busy||!catalog)return;
    const why=note[item.id]?.trim()??'';
    if(why.length<30){setError('Servono almeno 30 caratteri di motivazione.');return;}
    if(decision==='approved'&&!verified[item.id]){
      setError('Verifica esplicitamente le identità, gli URL e le dipendenze.');return;
    }
    setBusy(item.id);setError('');setSuccess('');
    try{
      if(decision==='reverted'){
        if(!verified[item.id])throw Error('Conferma identità e conseguenze del rollback.');
        await revertClimbingIdentityMerge({
          id:item.id,reason:why,sourceVersion:item.source_version,
        });
        setSuccess('Alias rimosso; scheda originaria ripristinata senza cancellare revisioni.');
      }else if(decision==='rejected'){
        await reviewClimbingIdentityMerge({
          id:item.id,decision:'rejected',reason:why,
          expectedSourceVersion:item.source_version,
          expectedTargetId:item.target_id,
        });
        setSuccess('Proposta respinta; nessun record è stato modificato.');
      }else{
        // Re-load the canonical source and complete parent graph immediately
        // before asking the server to atomically confirm the version.
        const [fresh,community]=await Promise.all([
          loadCuratedClimbing(),listReviewedCommunityIdentityStates(),
        ]);
        const freshLinks=buildClimbingPermalinks(fresh.records);
        const plan=preflightClimbingIdentityMerge({
          sourceId:item.source_id,targetId:item.target_id,kind:item.entity_kind,
          catalog:fresh.records,states:community,
          currentMerges:[...pending,...history].filter(m=>
            m.id!==item.id&&['pending','approved'].includes(m.status)),
          canonicalPath:id=>freshLinks.byRecord.get(id)?.path??null,
        });
        if(!plan.canApproveWithManualReview||
          plan.sourceVersion!==item.source_version||
          !plan.targetPath||!plan.targetName)
          throw Error('Dry-run non valido o dati cambiati. Aggiorna prima di decidere.');
        await reviewClimbingIdentityMerge({
          id:item.id,decision:'approved',reason:why,
          expectedSourceVersion:item.source_version,
          expectedTargetId:item.target_id,
          verifiedTargetName:plan.targetName,verifiedTargetPath:plan.targetPath,
        });
        setSuccess('Identità riconciliate tramite alias reversibile. Nessun dato G1 cancellato.');
      }
      setVerified(old=>({...old,[item.id]:false}));
      setOpen(null);setEvents({});
      await reload();
      // Preserve explicit outcome after reload resets loading messages.
      setSuccess(decision==='approved'?'Alias canonico approvato e revisionato.':
        decision==='reverted'?'Alias revocato: il record originale è ancora disponibile.':
        'Proposta respinta e conservata nello storico.');
    }catch(e){setError(e instanceof Error?e.message:'Operazione non riuscita.');}
    finally{setBusy(null);}
  };
  const viewHistory=async(id:string)=>{
    if(open===id){setOpen(null);return;}
    setOpen(id);setError('');
    try{
      const history=await listClimbingIdentityMergeEvents(id);
      setEvents(old=>({...old,[id]:history}));
    }catch{setError('Storico non disponibile. Nessun dato viene modificato.');}
  };
  const show=(item:ClimbingIdentityMerge,editable:boolean)=>{
    const plan=preview(item);
    const target=catalog?.records.find(r=>r.id===item.target_id);
    const source=states.find(s=>s.entity_id===item.source_id);
    const disabled=loading||busy!==null||!catalog;
    return <article className="cb-climb-identity-moderation-row" key={item.id}>
      <strong>{item.status==='pending'?'IN REVISIONE':item.status==='approved'?'ALIAS ATTIVO':
        item.status==='reverted'?'ALIAS REVOCATO':'NON ACCOLTO'} · {item.entity_kind}</strong>
      <p><b>Origine community</b>: {source?.facts.name??item.source_id}
        {' '}<small>v{item.source_version} · {item.source_id}</small></p>
      <p><b>Destinazione G1</b>: {target?.name??item.target_name??item.target_id}
        {' '}<small>{item.target_id}</small></p>
      {target&&<p><a href={links.byRecord.get(target.id)?.path}
        target="_blank" rel="noopener noreferrer">Apri scheda canonica</a></p>}
      <p>Fonte: <a href={item.evidence_url} rel="noopener noreferrer" target="_blank">
        Documento di identità</a></p>
      <p>{item.reason}</p>
      {editable&&<div className="cb-climb-identity-preview">
        <h3>Dry-run read-only · dati G1 invariati</h3>
        {!plan&&<p role="alert">Catalogo non disponibile: merge vietato.</p>}
        {plan&&<>
          <p>Riconciliazione verso: {plan.targetPath??'nessun percorso'}
            {' '}· versione origine {plan.sourceVersion??'non disponibile'}</p>
          {plan.blockers.map(b=><p role="alert" key={b}>{b}</p>)}
          {plan.warnings.map(w=><small key={w}>{w}</small>)}
          {source&&target&&<>
            <small>Coordinate origine: {typeof source.facts.latitude==='number'?
              source.facts.latitude+' / '+source.facts.longitude:'non documentate'};
              {' '}coordinate fonte G1:
              {' '}{target.point?target.point.lat+' / '+target.point.lon:'non documentate'}.
              La prossimità non dimostra l'identità.</small>
            <ClimbingVersionDiff
              before={comparableFacts(source.facts as Record<string,unknown>)}
              after={comparableFacts(target as unknown as Record<string,unknown>)}/>
          </>}
        </>}
        <p>Le differenze **non** vengono sovrascritte nel G1. Una
          fusione con figli, spunte o topo privati viene respinta dal server.</p>
      </div>}
      {editable&&<label>Motivazione della decisione
        <textarea value={note[item.id]??''} maxLength={1600} rows={3}
          onChange={event=>setNote(old=>({...old,[item.id]:event.target.value}))}/>
      </label>}
      {(editable||item.status==='approved')&&<label className="cb-community-moderation-check">
        <input type="checkbox" checked={verified[item.id]??false}
          onChange={e=>setVerified(old=>({...old,[item.id]:e.target.checked}))}/>
        Ho verificato la fonte, le due identità, il permalink G1 e
        l'assenza di relazioni/attività da spostare.
      </label>}
      <div className="cb-community-moderation-actions">
        {editable&&<>
          <button type="button" disabled={disabled||!plan?.canApproveWithManualReview||
            plan.sourceVersion!==item.source_version||!verified[item.id]}
            onClick={()=>void act(item,'approved')}>Approva alias reversibile</button>
          <button type="button" disabled={disabled}
            onClick={()=>void act(item,'rejected')}>Respinge proposta</button>
        </>}
        {item.status==='approved'&&<button type="button"
          disabled={disabled||!verified[item.id]}
          onClick={()=>void act(item,'reverted')}>Revoca alias · rollback</button>}
        <button type="button" disabled={disabled}
          onClick={()=>void viewHistory(item.id)}>
          {open===item.id?'Nascondi storico':'Storico decisioni'}</button>
      </div>
      {open===item.id&&<ol className="cb-community-revision-log">
        {(events[item.id]??[]).map(ev=><li key={ev.id}>
          <strong>{ev.event} · {new Date(ev.created_at).toLocaleString('it-IT')}</strong>
          <p>{ev.reason}</p>
          <small>{ev.before_status??'inizio'} → {ev.after_status}
            {' '}· revisione sorgente {ev.source_version}</small>
          {ev.source_snapshot&&<details><summary>Snapshot originale conservato</summary>
            <pre>{JSON.stringify(ev.source_snapshot,null,2)}</pre></details>}
        </li>)}
      </ol>}
    </article>;
  };
  return <section className="cb-community-moderation cb-climb-identity-moderation"
    aria-label="Moderazione identità duplicate">
    <h2>Identità duplicate · merge controllati</h2>
    <p>Soltanto associazioni community → G1 con fonte verificata.
      Il merge è un alias; non trasferisce tacitamente figli,
      fotografie, spunte, modifiche, ID o permalink originali.
      Lo storico conserva snapshot prima di ogni approvazione e revoca.</p>
    <button type="button" disabled={loading||busy!==null}
      onClick={()=>void reload()}>Aggiorna riconciliazioni</button>
    {loading&&<p role="status">Controllo identità e dipendenze…</p>}
    {error&&<p role="alert" className="cb-climb-collaboration-error">{error}</p>}
    {success&&<p role="status" className="cb-climb-collaboration-ok">{success}</p>}
    <h3>Proposte in attesa ({pending.length})</h3>
    {!pending.length&&!loading&&<p>Nessun duplicato da revisionare.</p>}
    <div>{pending.map(item=>show(item,true))}</div>
    <details className="cb-climb-collaboration-advanced">
      <summary>Storico fusioni e rollback ({history.length})</summary>
      <div>{history.map(item=>show(item,false))}</div>
    </details>
  </section>;
}
