import {useEffect,useState} from 'react';
import {SUPABASE_CONFIGURED,supabase} from '../lib/api';
import type {EditorialKind} from '../lib/editorialCms';
import type {EditorContentV1} from '../lib/editorContent';
import {normalizeDescriptionDocument,richDescriptionEnabled} from '../lib/cmsRichDescription';
import {EditorContentView} from '../lib/editorContentRender';

/** Render only a published document whose plain projection matches the displayed
 * description. No draft or arbitrary HTML can enter this component. */
export function PublishedRichDescription({kind,atlasId,description,className}:{kind:EditorialKind;atlasId?:string|null;description:string;className?:string}){
 const key=kind+':'+(atlasId??'');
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
 return richDescriptionEnabled()&&snapshot?.key===key&&snapshot.description===description.trim()?
  <div className={['cb-news-rich-body',className].filter(Boolean).join(' ')}><EditorContentView value={snapshot.document}/></div>:
  <p className={className}>{description}</p>;
}
