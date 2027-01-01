import {supabase} from './api';
import type {AtlasFields,EditorialContent,RevisionTarget,Entry,Revision} from './editorialCms';
import {safeShelterWebsite} from './shelterEditorial';

export const atlasV2PreviewAvailable=()=>import.meta.env.VITE_ATLAS_V2_CMS_PREVIEW_ENABLED==='true';
export const atlasV2PreviewReadOnly=()=>import.meta.env.VITE_ATLAS_V2_CMS_PREVIEW_READ_ONLY==='true';
export function atlasV2PreviewEnabled(){
 if(!atlasV2PreviewAvailable())return false;
 if(!atlasV2PreviewReadOnly())return true;
 if(typeof window==='undefined')return false;
 const params=new URLSearchParams(window.location.search);
 const mode=params.get('anteprima');
 const adminPath=window.location.pathname.replace(/\/+$/,'').endsWith('/amministrazione');
 // The canonical CMS is the default for administrators. Keep the existing
 // operational modules and explicit archive/recovery URLs available, without
 // persisting a legacy choice across the rest of the session.
 if(adminPath){
   if(['media','moderazione','riscatti','incarichi'].includes(params.get('vista')??''))return false;
   return mode!=='off';
 }
 return mode==='v2';
}

export type Candidate = {publication_state?:'draft'|'published';entity_id:string;kind:string;atlas_id:string;display_name:string;path:string;payload:Record<string,unknown>;external_fields:unknown;source:unknown;sections:{key:string;path:string;label:string;value:unknown}[];relations:{entity_id:string;kind:string;display_name:string;relation_type:string;direction:string}[];relation_count:number;assets:unknown[];published_revision:{id:string;content:EditorialContent}|null;editorial_head:{id:string;content:EditorialContent}|null};
export type CandidateSummary={categories:{kind:string;registered:number;seeded:number;with_description:number;with_assets:number}[];relations:number;assets:number;archive_bytes:number;database_bytes:number};
export async function readAtlasV2Candidate(target:Pick<RevisionTarget,'kind'|'atlas_id'>):Promise<Candidate|null>{
  const {data,error}=await supabase.rpc('cima_atlas_v2_read_candidate',{p_kind:target.kind,p_atlas_id:target.atlas_id});
  if(error)throw new Error('Dati candidato non disponibili.');
  return data as Candidate|null;
}
export async function readAtlasV2Summary():Promise<CandidateSummary>{
  const {data,error}=await supabase.rpc('cima_atlas_v2_candidate_summary');
  if(error||!data)throw new Error('Contatori candidato non disponibili.');
  return data as CandidateSummary;
}
const record=(x:unknown):Record<string,unknown>=>x!==null&&typeof x==='object'&&!Array.isArray(x)?x as Record<string,unknown>:{};
export function mergeLegacy(base:EditorialContent,overlay?:EditorialContent|null):EditorialContent{
  const result={...base,...overlay};
  if(overlay&&Object.prototype.hasOwnProperty.call(overlay,'description')&&!Object.prototype.hasOwnProperty.call(overlay,'description_v1'))delete result.description_v1;
  return result;
}
export function candidateBase(candidate:Candidate|null,target:RevisionTarget):EditorialContent{
  if(!candidate)return {};
  // Person source documents can be private even when the legacy dossier exists.
  // Never prefill a new editorial revision from that private payload.
  if(target.kind==='person')return mergeLegacy({},candidate.published_revision?.content);
  const p=candidate.payload;
  const desc=typeof p.description==='string'?p.description:target.kind==='ferrata'?record(p.editorial).ferrata:undefined;
  const base:EditorialContent={};
  if(typeof desc==='string')base.description=desc;
  if(target.kind==='refuge'||target.kind==='bivouac'){
    const web=p.website??record(record(p.facts).website).value;
    if(typeof web==='string'){const safe=safeShelterWebsite(web);if(safe)base.website_url=safe;}
  }
  return mergeLegacy(base,candidate.published_revision?.content);
}

export type AtlasFieldSpec={field_key:string;path:string[];label:string;value_type:'text'|'number'|'boolean';min_value:number|null;max_value:number|null;max_length:number;source_value:string|number|boolean|null;position:number;group?:string;unit?:string;step?:number;source_url?:string|null};
export type AtlasObservedField={path:string[];type:string;populated:number;mapped:boolean};
export type AtlasFieldBundle={specs:AtlasFieldSpec[];snapshots:Record<string,AtlasFields>;inventory?:AtlasObservedField[]};
export async function readAtlasFields(target:RevisionTarget):Promise<AtlasFieldBundle|null>{
 const {data,error}=await supabase.rpc('cima_atlas_v2_fields_read',{p_kind:target.kind,p_atlas_id:target.atlas_id});
 if(error)throw Error('Campi strutturati non disponibili.');return data as AtlasFieldBundle|null;
}
export function attachAtlasFields<T extends Entry|Revision>(row:T,bundle:AtlasFieldBundle|null):T{
 const id='revision_id' in row?row.revision_id:row.id;
 return {...row,content:{...row.content,atlas_fields:bundle?.snapshots[id]??{}}};
}
export async function saveAtlasFields(target:RevisionTarget,expected:string|null,content:EditorialContent,fields:AtlasFields):Promise<Entry>{
 const {atlas_fields:_,...legacy}=content;
 const {data,error}=await supabase.rpc('cima_atlas_v2_fields_save',{p_kind:target.kind,p_atlas_id:target.atlas_id,p_expected:expected,p_content:legacy,p_fields:fields});
 if(error)throw Error(error.code==='PT409'?'Revisione concorrente: ricarica la scheda.':'Salvataggio dei campi candidato non riuscito.');
 if(!Array.isArray(data)||!data[0])throw Error('Salvataggio non confermato.');
 return {...data[0],content:{...data[0].content,atlas_fields:fields}} as Entry;
}

/** Candidate writes are private; the global preview flag still blocks legacy/public operations. */
export const atlasV2PrivateWriteEnabled=(candidate:Candidate|null|undefined)=>Boolean(candidate)&&atlasV2PreviewEnabled();
