import { useEffect, useState, type FormEvent } from 'react';
import { OrganizationGalleryPanel } from './OrganizationGalleryPanel';
import { OrganizationDescriptionReview } from './OrganizationDescriptionReview';
import { OrganizationClaimReview } from './OrganizationClaimReview';
import { DescriptionPublicationControls } from './DescriptionPublicationControls';
import { adapters, differences, fieldDefinitions, getEditorialTarget, getEntry, listRevisions, pageTargets, restoreRevision, saveRevision, type EditorialContent, type Entry, type Revision, targetKey, type OrganizationKind, type Target } from '../lib/editorialCms';
import { editorialAdminHref, editorialDossierHref, readEditorialDestination, type EditorialDestination } from '../lib/editorialNavigation';

import {EDITORIAL_MEDIA_ENABLED,editorialMediaHref} from '../lib/editorialMediaNavigation';

type RequestedView = { destination: EditorialDestination; selectedFromList?:Target };
type TargetLookup = { request:RequestedView; target:Target|null };

export function OrganizationEditorialCms({workspaceNav=false}:{workspaceNav?:boolean}={}) {
  // This component only mounts after EditorialAdminPage has verified the server gate.
  const [requested,setRequested]=useState<RequestedView>(()=>({destination:readEditorialDestination(window.location.search)}));
  const [kind,setKind]=useState<OrganizationKind>(()=>requested.destination.mode==='target'?requested.destination.scope.kind:'cai');
  const [text,setText]=useState('');
  const [filter,setFilter]=useState('');
  const [page,setPage]=useState(0);
  const [targets,setTargets]=useState<Target[]|null>(null);
  const [lookup,setLookup]=useState<TargetLookup|null>(null);
  const destination=requested.destination;
  const inCatalog=destination.mode==='catalog';
  const selected=requested.selectedFromList??(lookup?.request===requested?lookup.target:null);
  useEffect(()=>{
    const onPopState=()=>setRequested({destination:readEditorialDestination(window.location.search)});
    window.addEventListener('popstate',onPopState);
    return()=>window.removeEventListener('popstate',onPopState);
  },[]);
  useEffect(()=>{
    if(destination.mode!=='target'||requested.selectedFromList)return;
    const c=new AbortController();
    const {kind,atlasId}=destination.scope;
    void getEditorialTarget(kind,atlasId,c.signal).then(target=>{
      if(!c.signal.aborted)setLookup({request:requested,target});
    }).catch(()=>{if(!c.signal.aborted)setLookup({request:requested,target:null});});
    return()=>c.abort();
  },[destination,requested]);
  function navigate(target?:Target) {
    const scope=target?{kind:target.kind,atlasId:target.atlas_id}:undefined;
    const href=editorialAdminHref(scope);
    const url=new URL(href,window.location.origin);
    if(url.pathname!==window.location.pathname||url.search!==window.location.search)
      window.history.pushState(null,'',href);
    const next=readEditorialDestination(url.search);
    setRequested({destination:next,selectedFromList:next.mode==='target'&&target?.active?target:undefined});
  }
  const [error,setError]=useState(false);
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    if(!inCatalog)return;
    let current=true;
    pageTargets(kind,filter,page).then(data=>{if(current)setTargets(data);}).catch(()=>{if(current)setError(true);});
    return()=>{current=false;};
  },[kind,filter,page,retry,inCatalog]);
  function browse(next:number,query=filter){setTargets(null);setError(false);setPage(next);setFilter(query);}
  return <section aria-labelledby="editorial-cms-title">
    <h2 id="editorial-cms-title">{workspaceNav?'Schede':'Contenuti dell’Atlante'}</h2>
    {!workspaceNav&&inCatalog&&EDITORIAL_MEDIA_ENABLED&&<p><a href={editorialMediaHref()}>Apri Libreria Media</a></p>}
    <p>Le revisioni dei testi restano nel CMS. Le modifiche salvate alle foto delle palestre cambiano invece la presentazione pubblica.</p>
    {selected
    ? <Editor key={targetKey(selected.kind,selected.atlas_id)} target={selected} close={()=>navigate()} />
    : !inCatalog ? <div>
      {destination.mode==='target'&&lookup?.request!==requested
        ? <p role="status">Apertura della scheda…</p>
        : <p role="status">Questa scheda non è disponibile nell’anagrafica editoriale.</p>}
      <button type="button" onClick={()=>navigate()}>Torna all’elenco</button>
    </div>
    : <>
      <form onSubmit={e=>{e.preventDefault();browse(0,text.trim());setRetry(n=>n+1);}}>
        <label>Tipo di scheda <select value={kind} onChange={e=>{setKind(e.target.value==='gym'?'gym':'cai');setText('');browse(0,'');}}>
          {Object.entries(adapters).map(([id,a])=><option key={id} value={id}>{a.label}</option>)}
        </select></label>
        <label>Cerca per nome <input value={text} onChange={e=>setText(e.target.value)} maxLength={100} /></label>
        <button>Cerca</button>
      </form>
      {error ? <p role="alert">Anagrafica editoriale non disponibile.</p> : targets===null ? <p role="status">Caricamento…</p> : <>
        {!targets.length && <p>Nessuna scheda trovata.</p>}
        <ul className="cb-org-admin__cards">{targets.map(target=><li key={targetKey(target.kind,target.atlas_id)}>
          <button onClick={()=>navigate(target)}>{target.display_name}</button>
        </li>)}</ul>
        <nav aria-label="Pagine del catalogo editoriale">
          {page>0 && <button onClick={()=>browse(page-1)}>Pagina precedente</button>}
          {targets.length===30 && <button onClick={()=>browse(page+1)}>Pagina successiva</button>}
        </nav>
      </>}
    </>}

  </section>;
}

function Editor({target,close}:{target:Target;close:()=>void}) {
  const [entry,setEntry]=useState<Entry|null|undefined>(undefined);
  const [draft,setDraft]=useState<EditorialContent>({});
  const [revisions,setRevisions]=useState<Revision[]>([]);
  const [chosen,setChosen]=useState<Revision|null>(null);
  const [confirm,setConfirm]=useState(false);
  const [pending,setPending]=useState(false);
  const [message,setMessage]=useState('');
  useEffect(()=>{
    let current=true;
    Promise.all([getEntry(target),listRevisions(target)]).then(([row,history])=>{
      if(!current)return;
      setEntry(row);setDraft(row?.content??{});setRevisions(history);
    }).catch(()=>{if(current)setMessage('Impossibile aprire l’editor. Il CMS potrebbe non essere ancora abilitato.');});
    return()=>{current=false;};
  },[target]);
  const dirty=differences(target.kind,entry?.content??{},draft).length>0;
  async function commit(e:FormEvent,restore=false) {
    e.preventDefault();
    if(pending||entry===undefined||(!restore&&!dirty)|| (restore&&(!entry||!chosen||!confirm)))return;
    setPending(true);setMessage('');
    try {
      const row=restore&&chosen&&entry ? await restoreRevision(target,entry.revision_id,chosen.id) : await saveRevision(target,entry?.revision_id??null,draft);
      setEntry(row);setDraft(row.content);setChosen(null);setConfirm(false);
      const success=restore?'Ripristinata come nuova revisione.':'Revisione salvata nel CMS.';
      setMessage(success);
      try {setRevisions(await listRevisions(target));}
      catch {setMessage(success+' Riapri la scheda per aggiornare la cronologia.');}
    } catch (error) {setMessage(error instanceof Error ? error.message : 'Operazione non riuscita.');}
    finally {setPending(false);}
  }
  const publicHref=editorialDossierHref(target);
  const diff=chosen?differences(target.kind,entry?.content??{},chosen.content):[];
  return <article>
    <button type="button" disabled={pending} onClick={close}>{dirty?'Torna all’elenco senza salvare l’ultima modifica':'Torna all’elenco'}</button>
    <h3>{target.display_name}</h3>
    {publicHref&&!dirty&&!pending&&<a href={publicHref}>Visualizza scheda</a>}
    {message && <p role="status">{message}</p>}
    {entry!==undefined && <>
      <p>{entry ? 'Revisione corrente: '+entry.revision_no : 'Nessuna revisione editoriale. I campi vuoti non rappresentano la scheda pubblica.'}</p>
      <form onSubmit={e=>void commit(e)}>
        {adapters[target.kind].fields.map(key=>{
          const f=fieldDefinitions[key];
          const props={value:draft[key]??'',maxLength:f.max,disabled:pending,onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLTextAreaElement>)=>setDraft(d=>({...d,[key]:e.target.value}))};
          return <label key={key}>{f.label}{f.control==='textarea'?<textarea {...props} rows={4} />:<input type={f.control} {...props} />}</label>;
        })}
        <button disabled={pending||!dirty}>Salva nuova revisione</button>
      </form>
      <h4>Cronologia</h4>
      {!revisions.length && <p>Nessuna revisione disponibile.</p>}
      <ol className="cb-org-admin__cards">{revisions.map(r=><li key={r.id}>
        <button type="button" disabled={pending || r.id===entry?.revision_id} onClick={()=>{setChosen(r);setConfirm(false);}}>Revisione {r.revision_no} · {new Date(r.created_at).toLocaleString('it-IT')}</button>
        {r.restored_from_id && <span> · Ripristino</span>}
      </li>)}</ol>
      {chosen && <section aria-label="Confronto revisioni">
        <h4>Confronto: corrente e revisione {chosen.revision_no}</h4>
        {!diff.length && <p>Nessuna differenza nei campi di questa scheda.</p>}
        {diff.map(d=><div key={d.key}><h5>{d.label}</h5>
          <div className="cb-org-admin__cols"><div><strong>Corrente</strong><pre>{d.before || 'Non compilato'}</pre></div><div><strong>Revisione {chosen.revision_no}</strong><pre>{d.after || 'Non compilato'}</pre></div></div>
        </div>)}
        {dirty ? <p>Salva o scarta le modifiche locali prima di ripristinare.</p> : <form onSubmit={e=>void commit(e,true)}>
          <label><span><input type="checkbox" required checked={confirm} onChange={e=>setConfirm(e.target.checked)} /> Confermo. Il ripristino crea una nuova revisione, senza cancellare la cronologia.</span></label>
          <button disabled={pending||!confirm||!diff.length}>Ripristina questa revisione</button>
        </form>}
      </section>}
    </>}
    {entry !== undefined && <OrganizationDescriptionReview key={targetKey(target.kind,target.atlas_id)}
      target={target} entry={entry} busy={pending||dirty} onBusy={setPending} onAdopt={row=>{
        setEntry(row);setDraft(row.content);setChosen(null);setConfirm(false);
        void listRevisions(target).then(setRevisions).catch(()=>setMessage('Riapri la scheda per aggiornare la cronologia.'));
      }} />}
    {entry !== undefined && <DescriptionPublicationControls target={target} entry={entry} dirty={dirty||pending} />}
    {target.kind === 'gym' && <OrganizationGalleryPanel key={target.atlas_id} atlasId={target.atlas_id} />}
    <OrganizationClaimReview target={target} />
  </article>;
}
