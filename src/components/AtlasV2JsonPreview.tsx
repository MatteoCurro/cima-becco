import {useEffect,useMemo,useState} from 'react';
import {applyRevisionFields} from '../lib/atlasV2Projection.mjs';
import {readArchivedRouteRecord} from '../lib/atlasV2Workspace';
import {candidateBase,type Candidate,type AtlasFieldSpec} from '../lib/atlasV2Cms';
import type {EditorialContent,RevisionTarget} from '../lib/editorialCms';
/** Private working output, never a publication action. Compound dataset
 * wrappers/children and published media/relations are composed by the publisher. */
export function AtlasV2JsonPreview({candidate,target,specs,draft}:{candidate:Candidate;target:RevisionTarget;specs:AtlasFieldSpec[];draft:EditorialContent}){
 const [record,setRecord]=useState<Record<string,unknown>|null>(null),[error,setError]=useState('');
 const ext=candidate.external_fields&&typeof candidate.external_fields==='object'?Object.keys(candidate.external_fields):[];
 const isTrail=candidate.kind==='trail',compound=ext.length>0&&!isTrail;
 useEffect(()=>{
  const abort=new AbortController();setRecord(null);setError('');
  if(isTrail){
   void readArchivedRouteRecord(candidate,abort.signal).then(result=>{
    if(!abort.signal.aborted){if(result)setRecord(result);else setError('Traccia esterna non disponibile: export completo non consentito.');}
   }).catch((e:unknown)=>{if(!abort.signal.aborted)setError(e instanceof Error?e.message:'Traccia non disponibile');});
  }else setRecord(candidate.payload);
  return()=>abort.abort();
 },[candidate,isTrail]);
 const preview=useMemo(()=>{
  if(!record)return null;
  try{
   const out=applyRevisionFields(record,specs,draft.atlas_fields??{});
   const base=candidateBase(candidate,target);
   if(Object.hasOwn(draft,'description')&&draft.description!==base.description){
    out.description=draft.description;
    if(candidate.kind==='trekking'&&out.recordType!=='project'&&out.editorial&&typeof out.editorial==='object'&&!Array.isArray(out.editorial))out.editorial={...out.editorial,description:draft.description};
   }
   return {record:out,error:''};
  }catch(e){return {record:null,error:e instanceof Error?e.message:'Proiezione non disponibile'};}
 },[record,specs,draft,candidate,target]);
 function download(){
  if(!preview?.record||compound)return;
  const blob=new Blob([JSON.stringify(preview.record,null,2)+'\n'],{type:'application/json'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download=candidate.atlas_id.replace(/[^A-Za-z0-9_-]/g,'-')+'.preview.json';
  a.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 return <section aria-label="Anteprima JSON privata">
 <h3>Record dal database</h3>
 <p>Anteprima delle modifiche correnti, anche non salvate. Non pubblica nulla; gli adattatori del publisher compongono i file completi e applicano i gate di pubblicazione.</p>
 {compound&&<p role="status">Record composto: tappe e varianti saranno ricostruite dal publisher. Il download di un record incompleto è disabilitato.</p>}
 {error||preview?.error?<p role="alert">{error||preview?.error}</p>:!preview?<p role="status">Ricostruzione del record…</p>:<>
 <div className="cb-editorial-workspace__bar"><button type="button" className="btn btn-light" disabled={compound||!preview.record} onClick={download}>Scarica record JSON privato</button><small>{candidate.kind} · {candidate.atlas_id}</small></div>
 <pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:'60vh',overflow:'auto'}}>{JSON.stringify(preview.record,null,2)}</pre>
 </>}
 </section>;
}
