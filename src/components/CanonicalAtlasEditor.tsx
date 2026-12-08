import {useEffect,useState} from 'react';
import {Editor} from './OrganizationEditorialCms';
import type {RevisionTarget} from '../lib/editorialCms';
import {currentGenericDossierPath,genericKindCategory,readGenericTargets,type GenericScope} from '../lib/canonicalAtlasCms';
import {publicCatalogHref,readPublicCatalogQuery} from '../lib/editorialPublicCatalog';
import {SUPABASE_CONFIGURED,supabase} from '../lib/api';
import {normalizeDescriptionDocument,richDescriptionEnabled} from '../lib/cmsRichDescription';
import {EditorContentView} from '../lib/editorContentRender';
import type {EditorContentV1} from '../lib/editorContent';

export function CanonicalAtlasEditor({scope,onSelectedName}:{scope:GenericScope;onSelectedName:(value:string|null)=>void}){
 const [target,setTarget]=useState<RevisionTarget|null|undefined>();
 useEffect(()=>{
  const c=new AbortController();
  void readGenericTargets([scope],c.signal).then(rows=>{if(!c.signal.aborted)setTarget(rows[0]??null);}).catch(()=>{if(!c.signal.aborted)setTarget(null);});
  return()=>c.abort();
 },[scope.kind,scope.id]);
 useEffect(()=>{onSelectedName(target?.display_name??null);return()=>onSelectedName(null);},[target,onSelectedName]);
 const close=()=>{const q=readPublicCatalogQuery(window.location.search);window.location.assign(publicCatalogHref(genericKindCategory(scope.kind)!,q.term,q.page,q.status));};
 return target?<Editor key={scope.kind+':'+scope.id} target={target} close={close} titleInShell/>:target===undefined?
   <p role="status">Apertura della scheda…</p>:<p role="alert">Scheda non abilitata alla gestione. <button className="btn btn-light" onClick={close}>Torna all’elenco</button></p>;
}

/** An editorial note complements, never overwrites, verified source facts.
 * Only the published projection is read, and only on a registered dossier. */
export function CanonicalPublishedNote(){
 const path=currentGenericDossierPath();
 const [snapshot,setSnapshot]=useState<{path:string;description:string;document?:EditorContentV1}>();
 useEffect(()=>{
   if(!path||!SUPABASE_CONFIGURED)return;
   const c=new AbortController(),timeout=setTimeout(()=>c.abort(),2800);
   void (async()=>{
    try{
     const {data,error}=await supabase.rpc('cima_cms_atlas_published_note',{p_path:path}).abortSignal(c.signal);
     if(c.signal.aborted||error||!Array.isArray(data)||data.length!==1)return;
     const row=data[0],description=row?.description;
     if(typeof description!=='string'||!description.trim()||description.length>2000)return;
     let document:EditorContentV1|undefined;
     if(row.description_v1&&richDescriptionEnabled())try{const rich=normalizeDescriptionDocument(row.description_v1);if(rich.description===description.trim())document=rich.document;}catch{/* plain fallback */}
     setSnapshot({path,description,document});
    }catch{/* source dossier unaffected */}
    finally{clearTimeout(timeout);}
   })();
   return()=>{clearTimeout(timeout);c.abort();};
 },[path]);
 if(!path||snapshot?.path!==path)return null;
 return <section className="cbv1-dossier__section" aria-label="Nota redazionale"><h2>Nota redazionale</h2>{snapshot.document?<div className="cb-news-rich-body"><EditorContentView value={snapshot.document}/></div>:<p>{snapshot.description}</p>}</section>;
}
