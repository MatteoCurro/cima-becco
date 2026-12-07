import { useEffect, useState, type FormEvent } from 'react';
import { EditorialWorkspacePanels } from './EditorialWorkspacePanels';
import { OrganizationGalleryPanel } from './OrganizationGalleryPanel';
import { OrganizationDescriptionReview } from './OrganizationDescriptionReview';
import { OrganizationClaimReview } from './OrganizationClaimReview';
import { ORG_CONTACTS_ENABLED, readContacts } from '../lib/orgContactsPublication';
import { DescriptionPublicationControls } from './DescriptionPublicationControls';
import { adapters, differences, fieldDefinitions, getEditorialTarget, getEntry, listRevisions, pageTargets, restoreRevision, saveRevision, type EditorialContent, type Entry, type Revision, targetKey, type EditorialKind, type Target } from '../lib/editorialCms';
import { editorialAdminHref, editorialDossierHref, readAtlasEditorialDestination, type AtlasEditorialDestination } from '../lib/editorialNavigation';

import {isShelterEditorialKind,SHELTER_EDITORIAL} from '../lib/shelterEditorial';
import {EDITORIAL_MEDIA_ENABLED,editorialMediaHref} from '../lib/editorialMediaNavigation';

type RequestedView = { destination: AtlasEditorialDestination; selectedFromList?:Target };
type TargetLookup = { request:RequestedView; target:Target|null };

export function OrganizationEditorialCms({workspaceNav=false,onSelectedName}:{workspaceNav?:boolean;onSelectedName?:(value:string|null)=>void}={}) {
  // This component only mounts after EditorialAdminPage has verified the server gate.
  const [requested,setRequested]=useState<RequestedView>(()=>({destination:readAtlasEditorialDestination(window.location.search)}));
  const [kind,setKind]=useState<EditorialKind>(()=>requested.destination.mode==='target'?requested.destination.scope.kind:'cai');
  const [text,setText]=useState('');
  const [filter,setFilter]=useState('');
  const [page,setPage]=useState(0);
  const [targets,setTargets]=useState<Target[]|null>(null);
  const [lookup,setLookup]=useState<TargetLookup|null>(null);
  const destination=requested.destination;
  const inCatalog=destination.mode==='catalog';
  const selected=requested.selectedFromList??(lookup?.request===requested?lookup.target:null);
  useEffect(()=>{onSelectedName?.(selected?.display_name??null);},[onSelectedName,selected?.display_name]);
  useEffect(()=>{
    const onPopState=()=>setRequested({destination:readAtlasEditorialDestination(window.location.search)});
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
    const next=readAtlasEditorialDestination(url.search);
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
  return <section aria-label={inCatalog?'Catalogo delle schede':'Editor della scheda'}>
    {!workspaceNav&&inCatalog&&EDITORIAL_MEDIA_ENABLED&&<p><a href={editorialMediaHref()}>Apri Libreria Media</a></p>}
    {inCatalog&&<p>Scegli una scheda da gestire. Le modifiche alla descrizione diventano visibili solo quando le pubblichi.</p>}
    {selected
    ? <Editor key={targetKey(selected.kind,selected.atlas_id)} target={selected} titleInShell={Boolean(onSelectedName)} close={()=>navigate()} />
    : !inCatalog ? <div>
      {destination.mode==='target'&&lookup?.request!==requested
        ? <p role="status">Apertura della scheda…</p>
        : <p role="status">Questa scheda non è disponibile nell’anagrafica editoriale.</p>}
      <button className="btn btn-light" type="button" onClick={()=>navigate()}>Torna all’elenco</button>
    </div>
    : <>
      <form className="cb-editorial-catalog__filters" onSubmit={e=>{e.preventDefault();browse(0,text.trim());setRetry(n=>n+1);}}>
        <label>Tipo di scheda <select value={kind} onChange={e=>{setKind(e.target.value as EditorialKind);setText('');browse(0,'');}}>
          {Object.entries(adapters).filter(([id])=>SHELTER_EDITORIAL||!isShelterEditorialKind(id)).map(([id,a])=><option key={id} value={id}>{a.label}</option>)}
        </select></label>
        <label>Cerca per nome <input value={text} onChange={e=>setText(e.target.value)} maxLength={100} /></label>
        <button className="btn btn-accent">Cerca</button>
      </form>
      {error ? <p role="alert">Anagrafica editoriale non disponibile.</p> : targets===null ? <p role="status">Caricamento…</p> : <>
        {!targets.length && <p>Nessuna scheda trovata.</p>}
        <ul className="cb-editorial-catalog__list">{targets.map(target=><li key={targetKey(target.kind,target.atlas_id)}>
          <button className="btn btn-light" type="button" onClick={()=>navigate(target)}>{target.display_name}</button>
        </li>)}</ul>
        <nav className="cb-editorial-workspace__bar" aria-label="Pagine del catalogo editoriale">
          {page>0 && <button className="btn btn-light" type="button" onClick={()=>browse(page-1)}>Pagina precedente</button>}
          {targets.length===30 && <button className="btn btn-light" type="button" onClick={()=>browse(page+1)}>Pagina successiva</button>}
        </nav>
      </>}
    </>}

  </section>;
}

function Editor({target,close,titleInShell}:{target:Target;close:()=>void;titleInShell:boolean}) {
  const [entry,setEntry]=useState<Entry|null|undefined>(undefined);
  const [draft,setDraft]=useState<EditorialContent>({});
  const [revisions,setRevisions]=useState<Revision[]>([]);
  const [chosen,setChosen]=useState<Revision|null>(null);
  const [confirm,setConfirm]=useState(false);
  const [confirmLeave,setConfirmLeave]=useState(false);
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
  const contactsEnabled=ORG_CONTACTS_ENABLED&&(target.kind==='gym'||target.kind==='cai');
  const dirty=differences(target.kind,entry?.content??{},draft).length>0;
  useEffect(()=>{
    if(!dirty&&!pending)return;
    const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};
    window.addEventListener('beforeunload',warn);
    return()=>window.removeEventListener('beforeunload',warn);
  },[dirty,pending]);

  async function commit(e:FormEvent,restore=false) {
    e.preventDefault();
    if(pending||entry===undefined||(!restore&&!dirty)|| (restore&&(!entry||!chosen||!confirm)))return;
    setPending(true);setMessage('');
    try {
      const candidate={...draft};
      if (!restore && contactsEnabled && (['website_url','contact_phone'] as const)
          .some(key=>(draft[key]??'')!==(entry?.content[key]??''))) {
        const contacts=readContacts({website_url:draft.website_url?.trim()||null,contact_phone:draft.contact_phone?.trim()||null});
        if (!contacts) throw new Error('Usa un indirizzo HTTPS valido e un telefono istituzionale con almeno 5 cifre.');
        Object.assign(candidate,contacts);
      }
      const row=restore&&chosen&&entry ? await restoreRevision(target,entry.revision_id,chosen.id) : await saveRevision(target,entry?.revision_id??null,candidate);
      setEntry(row);setDraft(row.content);setChosen(null);setConfirm(false);
      const success=restore?'Ripristinata come nuova revisione.':'Revisione salvata nel CMS.';
      setMessage(success);
      try {setRevisions(await listRevisions(target));}
      catch {setMessage(success+' Riapri la scheda per aggiornare la cronologia.');}
    } catch (error) {setMessage(error instanceof Error ? error.message : 'Operazione non riuscita.');}
    finally {setPending(false);}
  }
  const publicHref=editorialDossierHref(target);
  const organization=target.kind==='gym'||target.kind==='cai'?{...target,kind:target.kind}:null;
  const isAtlasShelter=isShelterEditorialKind(target.kind);
  const diff=chosen?differences(target.kind,entry?.content??{},chosen.content):[];
  const details=entry===undefined
    ? <p role="status">{message?'Editor non disponibile.':'Apertura dell’editor…'}</p>
    : <>
      {isAtlasShelter?<p>La bozza è privata. Pubblica la descrizione e il sito ufficiale dopo aver verificato la fonte.</p>:
        <p>Il salvataggio crea una versione privata. Da qui puoi poi pubblicare la descrizione.</p>}
      <form className="cb-editorial-catalog__form" onSubmit={e=>void commit(e)}>
        {adapters[target.kind].fields.map(key=>{
          const f=fieldDefinitions[key];
          const props={value:draft[key]??'',maxLength:f.max,disabled:pending,onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLTextAreaElement>)=>setDraft(d=>({...d,[key]:e.target.value}))};
          return <label key={key}>{f.label}{f.control==='textarea'?<textarea {...props} rows={6}/>:<input type={f.control} {...props}/>}</label>;
        })}
        <button className="btn btn-accent" disabled={pending||!dirty}>{isAtlasShelter?'Salva bozza':'Salva nuova revisione'}</button>
      </form>
      <DescriptionPublicationControls target={target} entry={entry} dirty={dirty||pending}/>
    </>;
  const contacts=entry===undefined ? <p role="status">Attendi l’apertura della scheda.</p> : <>
    <p>Inserisci solo il sito e il telefono istituzionali. I campi vuoti usano i dati già presenti nell’Atlante.</p>
    <form className="cb-editorial-catalog__form" onSubmit={event=>void commit(event)}>
      {(['website_url','contact_phone'] as const).map(key=>{
        const field=fieldDefinitions[key];
        return <label key={key}>{field.label}<input type={field.control} maxLength={field.max} value={draft[key]??''}
          disabled={pending} onChange={event=>setDraft(current=>({...current,[key]:event.target.value}))}/></label>;
      })}
      <button className="btn btn-accent" disabled={pending||!dirty}>Salva nuova revisione</button>
    </form>
    <DescriptionPublicationControls target={target} entry={entry} dirty={dirty||pending} contacts/>
  </>;
  const history=<>
    <h4>Cronologia</h4>
    {!revisions.length&&<p>Nessuna revisione disponibile.</p>}
    <ol className="cb-editorial-catalog__list">{revisions.map(r=><li key={r.id}>
      <button className="btn btn-light" type="button" disabled={pending||r.id===entry?.revision_id}
        onClick={()=>{setChosen(r);setConfirm(false);}}>Revisione {r.revision_no} · {new Date(r.created_at).toLocaleString('it-IT')}</button>
      {r.id===entry?.revision_id&&<span> Corrente</span>}
      {r.restored_from_id&&<span> Ripristino</span>}
    </li>)}</ol>
    {chosen&&<section aria-label="Confronto revisioni">
      <h4>Confronto: corrente e revisione {chosen.revision_no}</h4>
      {!diff.length&&<p>Nessuna differenza nei campi di questa scheda.</p>}
      {diff.map(d=><div key={d.key}><h5>{d.label}</h5>
        <div className="cb-org-admin__cols"><div><strong>Corrente</strong><pre>{d.before||'Non compilato'}</pre></div><div><strong>Revisione {chosen.revision_no}</strong><pre>{d.after||'Non compilato'}</pre></div></div>
      </div>)}
      {dirty?<p>Salva o scarta le modifiche locali prima di ripristinare.</p>:<form onSubmit={e=>void commit(e,true)}>
        <label><span><input type="checkbox" required checked={confirm} onChange={e=>setConfirm(e.target.checked)}/> Confermo. Il ripristino crea una nuova revisione, senza cancellare la cronologia.</span></label>
        <div className="cb-editorial-workspace__bar"><button className="btn btn-accent" disabled={pending||!confirm||!diff.length}>Ripristina questa revisione</button></div>
      </form>}
    </section>}
  </>;
  const panels=[
    {id:'scheda',label:isAtlasShelter?'Contenuto':'Descrizione',content:details},
    ...(contactsEnabled?[{id:'recapiti',label:'Recapiti',content:contacts}]:[]),
    {id:'cronologia',label:'Cronologia',content:history},
    ...(organization?[{id:'proposte',label:'Proposte',content:entry!==undefined?<OrganizationDescriptionReview
      target={organization} entry={entry} busy={pending||dirty} onBusy={setPending} onAdopt={row=>{
        setEntry(row);setDraft(row.content);setChosen(null);setConfirm(false);
        void listRevisions(target).then(setRevisions).catch(()=>setMessage('Riapri la scheda per aggiornare la cronologia.'));
      }}/>:<p role="status">Attendi l’apertura della scheda.</p>}]:[]),
    ...(target.kind==='gym'?[{id:'foto',label:'Foto',content:<>
      {EDITORIAL_MEDIA_ENABLED&&(dirty||pending?<p>Salva o scarta le modifiche prima di aprire la Libreria Media.</p>:<a className="btn btn-light" href={editorialMediaHref(target.atlas_id)}>Apri foto in Libreria Media</a>)}
      <OrganizationGalleryPanel atlasId={target.atlas_id}/>
    </>}]:[]),
    ...(organization?[{id:'incarichi',label:'Riscatti e incarichi',content:<OrganizationClaimReview target={organization}/>}]:[]),
  ];
  return <div className="cb-editorial-workspace__panel">
    {!titleInShell&&<h3>{target.display_name}</h3>}
    <div className="cb-editorial-workspace__bar">
      <button className="btn btn-light" type="button" disabled={pending} onClick={()=>dirty?setConfirmLeave(true):close()}>
        Torna all’elenco
      </button>
      {publicHref&&!dirty&&!pending&&<a className="btn btn-light" href={publicHref}>Visualizza scheda</a>}
    </div>
    {confirmLeave&&dirty&&<div className="cb-editorial-workspace__bar" role="group" aria-label="Modifiche non salvate">
      <p>La scheda contiene modifiche non salvate. Se esci, le perdi.</p>
      <button className="btn btn-light" type="button" onClick={()=>setConfirmLeave(false)}>Continua a modificare</button>
      <button className="btn btn-light" type="button" disabled={pending} onClick={close}>Esci senza salvare</button>
    </div>}
    {message&&<p role="status">{message}</p>}
    <EditorialWorkspacePanels label="Strumenti della scheda" initial={organization&&window.location.hash==='#incarichi'?'incarichi':'scheda'} panels={panels}/>
  </div>;
}
