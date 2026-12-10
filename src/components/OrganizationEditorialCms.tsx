import {atlasV2PreviewEnabled,atlasV2PreviewReadOnly} from '../lib/atlasV2Cms';
import {AtlasV2FieldsPanel} from './AtlasV2FieldsPanel';
import {AtlasV2JsonPreview} from './AtlasV2JsonPreview';
import {AtlasV2PublicationControls} from './AtlasV2PublicationControls';
import {AtlasV2SourcePanels} from './AtlasV2CandidatePanels';
import {AtlasV2TrackPanel} from './AtlasV2TrackPanel';
import {AtlasV2MediaPanel} from './AtlasV2MediaPanel';
import {AtlasV2RelationsEditor} from './AtlasV2RelationsEditor';
import {AtlasV2ClimbingEditor} from './AtlasV2ClimbingEditor';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { EditorialWorkspacePanels } from './EditorialWorkspacePanels';
import { OrganizationGalleryPanel } from './OrganizationGalleryPanel';
import { OrganizationDescriptionReview } from './OrganizationDescriptionReview';
import { OrganizationClaimReview } from './OrganizationClaimReview';
import { DescriptionPublicationControls } from './DescriptionPublicationControls';
import { adapters, getEditorialTarget, pageTargets, targetKey, type EditorialKind, type EditorialPanelId, type Target, type RevisionTarget } from '../lib/editorialCms';
import { useEditorialRevision } from '../lib/useEditorialRevision';
import { EditorialRevisionForm } from './EditorialFields';
import { EditorialRevisionHistory } from './EditorialRevisionHistory';
import { editorialAdminHref, editorialDossierHref, readAtlasEditorialDestination, type AtlasEditorialDestination } from '../lib/editorialNavigation';

import {publicCatalogHref,readPublicCatalogQuery} from '../lib/editorialPublicCatalog';
import {isShelterEditorialKind,SHELTER_EDITORIAL} from '../lib/shelterEditorial';
import {EDITORIAL_MEDIA_ENABLED,editorialMediaHref} from '../lib/editorialMediaNavigation';

type RequestedView = { destination: AtlasEditorialDestination; selectedFromList?:Target };
type TargetLookup = { request:RequestedView; target:Target|null };

export function OrganizationEditorialCms({workspaceNav=false,catalogKind,onSelectedName}:{workspaceNav?:boolean;catalogKind?:EditorialKind;onSelectedName?:(value:string|null)=>void}={}) {
  // This component only mounts after EditorialAdminPage has verified the server gate.
  const [requested,setRequested]=useState<RequestedView>(()=>({destination:readAtlasEditorialDestination(window.location.search)}));
  const [kind,setKind]=useState<EditorialKind>(()=>requested.destination.mode==='target'?requested.destination.scope.kind:catalogKind??'cai');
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
    const previous=readPublicCatalogQuery(window.location.search);
    if(!scope&&new URLSearchParams(window.location.search).has('pagina')){window.location.assign(publicCatalogHref(kind,previous.term,previous.page,previous.status));return;}
    const href=scope?editorialAdminHref(scope):editorialAdminHref()+'?vista=elenco';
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
    {inCatalog&&!catalogKind&&<p>Scegli una scheda da gestire. Le modifiche alla descrizione diventano visibili solo quando le pubblichi.</p>}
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
        {!catalogKind&&<label>Tipo di scheda <select value={kind} onChange={e=>{setKind(e.target.value as EditorialKind);setText('');browse(0,'');}}>
          {Object.entries(adapters).filter(([id])=>SHELTER_EDITORIAL||!isShelterEditorialKind(id)).map(([id,a])=><option key={id} value={id}>{a.label}</option>)}
        </select></label>}
        <label>Cerca per nome <input value={text} onChange={e=>setText(e.target.value)} maxLength={100} /></label>
        <button className="btn btn-accent">Cerca</button>
      </form>
      {error ? <p role="alert">Anagrafica editoriale non disponibile.</p> : targets===null ? <p role="status">Caricamento…</p> : <>
        {!targets.length && <p>Nessuna scheda trovata.</p>}
        <ul className="cb-editorial-catalog__list">{targets.map(target=><li key={targetKey(target.kind,target.atlas_id)}>
          <button className="btn btn-light" type="button" onClick={()=>navigate(target)}>{target.display_name}</button>
          {editorialDossierHref(target)&&<a href={editorialDossierHref(target)!} target="_blank" rel="noopener noreferrer">Visualizza</a>}
        </li>)}</ul>
        <nav className="cb-editorial-workspace__bar" aria-label="Pagine del catalogo editoriale">
          {page>0 && <button className="btn btn-light" type="button" onClick={()=>browse(page-1)}>Pagina precedente</button>}
          {targets.length===30 && <button className="btn btn-light" type="button" onClick={()=>browse(page+1)}>Pagina successiva</button>}
        </nav>
      </>}
    </>}

  </section>;
}

export function Editor({ target, close, titleInShell }: { target: RevisionTarget; close: () => void; titleInShell: boolean }) {
  const controller = useEditorialRevision(target);
  const { entry, draft, revisions, dirty, pending, message } = controller;
  const readOnly=atlasV2PreviewEnabled()&&atlasV2PreviewReadOnly()&&!controller.candidate;
  const [confirmLeave, setConfirmLeave] = useState(false);
  const legacy=target.kind==='gym'||target.kind==='cai'||isShelterEditorialKind(target.kind);
  const adapter=legacy?adapters[target.kind as EditorialKind]:{fields:['description'] as const,panels:[{id:'scheda' as const,label:'Contenuto'},{id:'cronologia' as const,label:'Cronologia'}]};
  const publicHref = (controller.candidate?.publication_state==='draft'||target.publication_state==='draft')?null:legacy?editorialDossierHref(target as Target):target.path?import.meta.env.BASE_URL+target.path.slice(1):null;
  // Stable identity: child review components use this target as an effect dependency.
  const organization = useMemo(() => target.kind === 'gym' || target.kind === 'cai'
    ? { ...target, kind: target.kind } : null, [target]);
  const isAtlasShelter = isShelterEditorialKind(target.kind);

  const unavailable = entry === undefined ? (
    controller.loadError ? <div role="alert">
      <p>Impossibile aprire l’editor. Il CMS potrebbe non essere ancora abilitato.</p>
      <button className="btn btn-light" type="button" onClick={controller.retryLoad}>Riprova</button>
    </div> : <p role="status">Apertura dell’editor…</p>
  ) : null;
  const details = entry === undefined ? unavailable : <>
    <p>{isAtlasShelter
      ? 'La bozza è privata. Pubblica la descrizione e il sito ufficiale dopo aver verificato la fonte.'
      : controller.candidate?'Il salvataggio crea una versione privata. La pubblicazione è separata.':'Il salvataggio crea una versione privata. Da qui puoi poi pubblicare la descrizione.'}</p>
    <EditorialRevisionForm fields={adapter.fields} draft={draft}
      onChange={controller.changeField} onRichChange={controller.changeRichDescription}
      richProblem={controller.richProblem} editorEpoch={controller.editorEpoch} onSave={() => { void controller.save().then(saved => { if (saved) setConfirmLeave(false); }); }}
      onDiscard={() => { controller.discard(); setConfirmLeave(false); }} dirty={dirty} pending={pending} readOnly={readOnly}
      saveLabel={isAtlasShelter ? 'Salva bozza' : 'Salva nuova revisione'} />
    {!controller.candidate&&(readOnly?<p>Anteprima di sola consultazione.</p>:<DescriptionPublicationControls target={target} entry={entry} dirty={dirty}
      busy={pending} onBusyChange={controller.setExternalBusy} />)}
  </>;
  const history = entry === undefined ? unavailable : <EditorialRevisionHistory
    key={entry?.revision_id ?? 'empty'} target={target} entry={entry} revisions={revisions}
    dirty={dirty} pending={pending||readOnly} onRestore={controller.restore} />;

  const contentByPanel: Record<EditorialPanelId, ReactNode> = {
    scheda: details,
    cronologia: history,
    proposte: organization && (entry !== undefined
      ? <OrganizationDescriptionReview target={organization} entry={entry} busy={pending || dirty}
          onBusy={controller.setExternalBusy} onAdopt={controller.adopt} />
      : unavailable),
    foto: target.kind === 'gym' && (readOnly?<p>Le foto della fonte e dell’archivio candidato sono consultabili nella scheda Media.</p>:<>
      {EDITORIAL_MEDIA_ENABLED && (dirty || pending
        ? <p>Salva o scarta le modifiche prima di aprire la Libreria Media.</p>
        : <a className="btn btn-light" href={editorialMediaHref(target.atlas_id)}>Apri foto in Libreria Media</a>)}
      <OrganizationGalleryPanel atlasId={target.atlas_id} />
    </>),
    incarichi: organization && <OrganizationClaimReview target={organization} />,
  };
  const panels: {id:string;label:string;content:ReactNode}[] = adapter.panels.filter(p=>controller.candidate?(p.id==='scheda'||p.id==='cronologia'):(!readOnly||p.id==='scheda'||p.id==='cronologia'||p.id==='foto')).map(panel => ({ ...panel, content: contentByPanel[panel.id] }));
  if(controller.candidate){const candidate=controller.candidate;
    panels.push({id:'atlas-fields',label:'Informazioni',content:<AtlasV2FieldsPanel specs={controller.fieldSpecs} inventory={controller.fieldInventory} payload={candidate.payload} fields={draft.atlas_fields??{}} onChange={controller.changeAtlasField} onSave={()=>void controller.save()} onDiscard={controller.discard} dirty={dirty} pending={pending} readOnly={readOnly} richProblem={controller.richProblem}/>},
      {id:'atlas-data',label:'Fonti (avanzate)',content:<AtlasV2SourcePanels candidate={candidate} mode="data"/>},
      {id:'atlas-json',label:'Anteprima JSON',content:<AtlasV2JsonPreview candidate={candidate} target={target} specs={controller.fieldSpecs} draft={draft}/>},
      {id:'atlas-media',label:'Media',content:<AtlasV2MediaPanel key={candidate.entity_id} candidate={candidate}/>},
      {id:'atlas-map',label:'Mappa e traccia',content:<><AtlasV2SourcePanels candidate={candidate} mode="map"/><AtlasV2TrackPanel key={candidate.entity_id} candidate={candidate}/></>},
      {id:'atlas-relations',label:'Relazioni',content:<AtlasV2RelationsEditor key={candidate.entity_id} candidate={candidate}/>});
    if(target.kind.startsWith("climbing_"))panels.push({id:"atlas-climbing",label:"Falesia, settori e vie",content:<AtlasV2ClimbingEditor key={candidate.entity_id} candidate={candidate}/>});
    const order=["atlas-climbing","atlas-fields","scheda","atlas-media","atlas-map","atlas-relations","cronologia","atlas-json","atlas-data"];panels.sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id));
  }
  return <div className="cb-editorial-workspace__panel">
    {!titleInShell && <h3>{target.display_name}</h3>}
    {controller.candidate&&<p role="status">{controller.candidate.publication_state==='draft'?'Nuova scheda privata · non visibile sul sito.':'Le modifiche salvate restano private finché non premi Pubblica.'}</p>}
    {readOnly&&<p role="status">Anteprima CMS v2 · sola consultazione. Nessuna modifica ai dati pubblicati.{entry!==undefined&&!controller.candidate?' Scheda non ancora riconciliata nel database candidato.':''}</p>}
    <div className="cb-editorial-workspace__bar">
      <button className="btn btn-light" type="button" disabled={pending}
        onClick={() => dirty ? setConfirmLeave(true) : close()}>Torna all’elenco</button>
      {publicHref && !dirty && !pending && <a className="btn btn-light" href={publicHref}>Visualizza scheda</a>}
      {entry && <span>Revisione salvata {entry.revision_no}</span>}
    </div>
    {confirmLeave && dirty && <div className="cb-editorial-workspace__bar" role="group" aria-label="Modifiche non salvate">
      <p>La scheda contiene modifiche non salvate. Se esci, le perdi.</p>
      <button className="btn btn-light" type="button" onClick={() => setConfirmLeave(false)}>Continua a modificare</button>
      <button className="btn btn-light" type="button" disabled={pending} onClick={close}>Esci senza salvare</button>
    </div>}
    {message && <p role="status">{message}</p>}
    {controller.candidate&&entry!==undefined&&<AtlasV2PublicationControls key={controller.candidate.entity_id} candidate={controller.candidate} entry={entry} dirty={dirty} busy={pending} onBusyChange={controller.setExternalBusy}/>}
    <EditorialWorkspacePanels key={controller.candidate?.entity_id??"legacy"} label="Strumenti della scheda"
      initial={controller.candidate?(target.kind.startsWith("climbing_")?"atlas-climbing":"atlas-fields"):organization && window.location.hash === '#incarichi' ? 'incarichi' : 'scheda'} panels={panels} />
  </div>;
}
