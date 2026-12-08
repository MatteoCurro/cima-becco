import {supabase} from './api';
import type {EditorialContent,RevisionTarget} from './editorialCms';
import {safeShelterWebsite} from './shelterEditorial';

export const atlasV2PreviewEnabled=()=>import.meta.env.VITE_ATLAS_V2_CMS_PREVIEW_ENABLED==='true';
export type Candidate = {entity_id:string;kind:string;atlas_id:string;display_name:string;path:string;payload:Record<string,unknown>;external_fields:unknown;source:unknown;sections:{key:string;path:string;label:string;value:unknown}[];relations:{entity_id:string;kind:string;display_name:string;relation_type:string;direction:string}[];relation_count:number;assets:unknown[];published_revision:{id:string;content:EditorialContent}|null;editorial_head:{id:string;content:EditorialContent}|null};
export type CandidateSummary={categories:{kind:string;registered:number;seeded:number;with_description:number;with_assets:number}[];relations:number;assets:number;archive_bytes:number;database_bytes:number};
export async function readAtlasV2Candidate(target:RevisionTarget):Promise<Candidate|null>{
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
