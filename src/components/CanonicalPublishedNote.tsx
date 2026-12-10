import {useEffect,useState} from 'react';
import {useAtlasEditorialPublished} from '../lib/atlasEditorialPublished';
import {currentGenericDossierPath} from '../lib/canonicalAtlasCms';
import {SUPABASE_CONFIGURED,supabase} from '../lib/api';
import {normalizeDescriptionDocument,richDescriptionEnabled} from '../lib/cmsRichDescription';
import {EditorContentView} from '../lib/editorContentRender';
import type {EditorContentV1} from '../lib/editorContent';
/** An editorial note complements, never overwrites, verified source facts.
 * Only the published projection is read, and only on a registered dossier. */
export const ferrataInlineDescription=(path:string|null)=>Boolean(path&&/^\/ferrate\/[^/]+\/$/.test(path));
export function useCanonicalPublishedDescription(enabled=true){
 const path=currentGenericDossierPath();
 const [snapshot,setSnapshot]=useState<{path:string;description:string;document?:EditorContentV1}>();
 useEffect(()=>{
   if(!path||!enabled||!SUPABASE_CONFIGURED)return;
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
 },[path,enabled]);
 return enabled&&path&&snapshot?.path===path?snapshot:null;
}
export function CanonicalPublishedNote(){
 const path=currentGenericDossierPath();
 const {data:published}=useAtlasEditorialPublished();
 const snapshot=useCanonicalPublishedDescription(!ferrataInlineDescription(path));
 if(!snapshot||published?.description?.trim())return null;
 return <section className="cbv1-dossier__section" aria-label="Nota redazionale"><h2>Nota redazionale</h2>{snapshot.document?<div className="cb-news-rich-body"><EditorContentView value={snapshot.document}/></div>:<p>{snapshot.description}</p>}</section>;
}
