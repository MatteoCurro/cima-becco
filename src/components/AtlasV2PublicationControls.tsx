import {useEffect,useState} from 'react';
import {supabase} from '../lib/api';
import type {Candidate} from '../lib/atlasV2Cms';
import type {Entry} from '../lib/editorialCms';
type Status={request_id:string;revision_id:string|null;requested_at:string;state:'ready_for_shadow'|'cancelled'|'superseded'|'exported'|'stale'};
export function AtlasV2PublicationControls({candidate,entry,dirty,busy,onBusyChange}:{candidate:Candidate;entry:Entry|null;dirty:boolean;busy:boolean;onBusyChange:(value:boolean)=>void}){
 const [status,setStatus]=useState<Status|null|undefined>(undefined),[error,setError]=useState('');
 const source=candidate.source&&typeof candidate.source==='object'?candidate.source as Record<string,unknown>:{};
 const md5=typeof source.content_md5==='string'?source.content_md5:'';
 const revision=entry?.revision_id??null;
 useEffect(()=>{const abort=new AbortController();setStatus(undefined);setError('');
  void supabase.rpc('cima_atlas_v2_publication_status',{p_entity:candidate.entity_id}).abortSignal(abort.signal).then(({data,error})=>{
    if(abort.signal.aborted)return;if(error){setError('Coda non disponibile. Riapri la scheda.');return;}setStatus(data as Status|null);
  });
  return()=>abort.abort();
 },[candidate.entity_id,revision]);
 async function act(cancel=false){
  if(busy||dirty||!md5||status===undefined)return;
  onBusyChange(true);setError('');
  try{
   const result=cancel&&status?await supabase.rpc('cima_atlas_v2_cancel_publication',{p_entity:candidate.entity_id,p_request:status.request_id}):
    await supabase.rpc('cima_atlas_v2_prepare_publication',{p_entity:candidate.entity_id,p_expected:revision,p_source_md5:md5,p_external_fields:candidate.external_fields??{}});
   if(result.error)throw Error(result.error.code==='PT409'?'La scheda è cambiata. Riaprila prima di preparare la pubblicazione.':'Operazione sulla coda non riuscita.');
   setStatus(result.data as Status);
  }catch(e){setError(e instanceof Error?e.message:'Operazione non riuscita.');}finally{onBusyChange(false);}
 }
 async function exportRequest(){
  if(!status||status.state!=='ready_for_shadow'||busy||dirty)return;
  onBusyChange(true);setError('');
  try{
   const {data,error}=await supabase.rpc('cima_atlas_v2_publication_bundle',{p_entity:candidate.entity_id,p_request:status.request_id});
   if(error||!data)throw Error(error?.code==='PT409'?'Revisione non più attuale: riapri la scheda.':'Export privato non disponibile.');
   const blob=new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'});
   const url=URL.createObjectURL(blob),a=document.createElement('a');
   a.href=url;a.download='atlas-request-'+status.request_id+'.json';a.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  }catch(e){setError(e instanceof Error?e.message:'Export non riuscito.');}finally{onBusyChange(false);}
 }
 const publishEnabled=import.meta.env.VITE_ATLAS_V2_PUBLISH_ENABLED==='true';
 const ready=status?.state==='ready_for_shadow',stale=status?.state==='stale';
 return <section aria-label="Preparazione pubblicazione">
 <h3>Pubblicazione</h3>
 <p>{publishEnabled?'Pubblica la revisione con testi, informazioni, fotografie, topo e collegamenti. Il sito verrà aggiornato dal prossimo rilascio confermato.':'Prepara una versione privata con testi, informazioni, fotografie, topo e collegamenti. Il sito pubblico non viene aggiornato da questa azione.'}</p>
 {status===undefined&&!error?<p role="status">Lettura della coda…</p>:null}
 {ready?<p role="status">Versione pronta per la generazione shadow.</p>:stale?<p role="status">La scheda è cambiata: prepara la revisione aggiornata.</p>:status?.state==='cancelled'?<p>Richiesta annullata.</p>:status?.state==='exported'?<p>Versione esportata in shadow.</p>:null}
 {dirty&&<p>Salva o scarta le modifiche prima di preparare la pubblicazione.</p>}
 <div className="cb-editorial-workspace__bar">
 <button className="btn btn-accent" type="button" disabled={busy||dirty||status===undefined||!md5} onClick={()=>void act()}>{ready?'Aggiorna richiesta':publishEnabled?'Pubblica':'Prepara pubblicazione'}</button>
 {ready&&<button type="button" className="btn btn-light" disabled={busy||dirty} onClick={()=>void exportRequest()}>Scarica richiesta privata</button>}
 {(ready||stale)&&<button className="btn btn-light" type="button" disabled={busy||dirty} onClick={()=>void act(true)}>Annulla richiesta</button>}
 </div>
 {error&&<p role="alert">{error}</p>}
 </section>;
}
