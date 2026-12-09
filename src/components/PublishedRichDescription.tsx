import {useEffect,useState} from 'react';
import {useAtlasEditorialPublished} from '../lib/atlasEditorialPublished';
import {SUPABASE_CONFIGURED,supabase} from '../lib/api';
import type {EditorialKind} from '../lib/editorialCms';
import type {EditorContentV1} from '../lib/editorContent';
import {normalizeDescriptionDocument,richDescriptionEnabled} from '../lib/cmsRichDescription';
import {EditorContentView} from '../lib/editorContentRender';

/** Render only a published document whose plain projection matches the displayed
 * description. No draft or arbitrary HTML can enter this component. */
export function PublishedRichDescription({kind,atlasId,description,className}:{kind:EditorialKind;atlasId?:string|null;description:string;className?:string}){
 const key=kind+':'+(atlasId??'');
 const {data:published}=useAtlasEditorialPublished(kind);
 const [snapshot,setSnapshot]=useState<{key:string;description:string;document:EditorContentV1}>();
 useEffect(()=>{
  if(!atlasId||!SUPABASE_CONFIGURED||!richDescriptionEnabled())return;
  const c=new AbortController(),timeout=setTimeout(()=>c.abort(),2800);
  void (async()=>{
   try{
    const {data,error}=await supabase.rpc('cima_cms_description_rich_public',{p_kind:kind,p_atlas_id:atlasId}).abortSignal(c.signal);
    if(c.signal.aborted||error||!Array.isArray(data)||data.length!==1)return;
    const value=normalizeDescriptionDocument(data[0]?.description_v1);
    if(value.document)setSnapshot({key,description:value.description,document:value.document});
   }catch{/* Plain projection is authoritative fallback. */}
   finally{clearTimeout(timeout);}
  })();
  return()=>{clearTimeout(timeout);c.abort();};
 },[key,kind,atlasId]);
 // The static V2 release is authoritative when available. Legacy RPC
 // remains a fallback for existing pages not yet included in a release.
 if(typeof published?.description==='string'&&published.description.trim()){
  if(published.document&&richDescriptionEnabled())try{
   const value=normalizeDescriptionDocument(published.document);
   if(value.description===published.description.trim()&&value.document)
    return <div className={['cb-news-rich-body',className].filter(Boolean).join(' ')}><EditorContentView value={value.document}/></div>;
  }catch{/* Plain projection remains authoritative. */}
  return <p className={className}>{published.description}</p>;
 }
 return richDescriptionEnabled()&&snapshot?.key===key&&snapshot.description===description.trim()?
  <div className={['cb-news-rich-body',className].filter(Boolean).join(' ')}><EditorContentView value={snapshot.document}/></div>:
  <p className={className}>{description}</p>;
}
