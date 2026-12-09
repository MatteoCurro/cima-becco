import {supabase} from './api';
export const itineraryHref=(entityId:string)=>import.meta.env.BASE_URL+'amministrazione/?'+new URLSearchParams({vista:'itinerari',anteprima:'v2',itinerario:entityId});
export type IntakeRow={source_id:string;external_id:string;display_name:string;activities:string[];facts:Record<string,unknown>;review_state:string;source_url:string;rights_status:string;point_count:number};
export type IntakePatch=Partial<Record<'title'|'description'|'approach'|'descent'|'editorial_note',string>>;
export type IntakeDetail=Omit<IntakeRow,'point_count'>&{entity_id:string;atlas_id:string;match_evidence:Record<string,unknown>;rights:Record<string,unknown>;source_sha256:string;stored_sha256:string;storage_key:string;head:number;patch:IntakePatch;history:{revision_no:number;created_at:string}[]};
export type IntakeSource={parts:number[][][];sections:{key:string;label:string;value:string}[];language:string;title:string};
const obj=(x:unknown):Record<string,unknown>=>x!==null&&typeof x==='object'&&!Array.isArray(x)?x as Record<string,unknown>:{};
const sha=async(b:ArrayBuffer)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');
export function parseIntakeSource(raw:unknown,id:string):IntakeSource{
 const d=obj(raw);if(String(d.document_id)!==id)throw Error('Identità fonte non valida');
 const sourceGeometry=obj(d.geometry).geom_detail;
 const g=obj(typeof sourceGeometry==='string'?JSON.parse(sourceGeometry):sourceGeometry);
 const parts=g.type==='LineString'?[g.coordinates]:g.type==='MultiLineString'?g.coordinates:null;
 if(!Array.isArray(parts)||!parts.length)throw Error('Traccia assente');
 const lines=parts.map(part=>{
 if(!Array.isArray(part)||part.length<2)throw Error('Segmento non valido');
 return part.map(p=>{
 if(!Array.isArray(p)||p.length<2||typeof p[0]!=='number'||typeof p[1]!=='number'||!Number.isFinite(p[0])||!Number.isFinite(p[1]))throw Error('Coordinata non valida');
 const lon=p[0]/6378137*180/Math.PI,lat=(2*Math.atan(Math.exp(p[1]/6378137))-Math.PI/2)*180/Math.PI;
 if(lon<5||lon>19||lat<35||lat>49)throw Error('Coordinate fuori ambito');return [lon,lat];
 });
 });
 const locales=Array.isArray(d.locales)?d.locales.map(obj):[];
 const l=locales.find(x=>x.lang==='it'&&x.title)??locales.find(x=>x.title)??{};
 const names:Record<string,string>={description:'Descrizione',route:'Itinerario',approach:'Avvicinamento',descent:'Discesa',remarks:'Note',gear:'Materiale',external_resources:'Risorse esterne'};
 const sections=Object.entries(l).filter(([k,v])=>!['title','title_prefix','lang','version','summary'].includes(k)&&typeof v==='string'&&v.trim()).map(([k,v])=>({key:k,label:names[k]??k,value:String(v)}));
 return {parts:lines,sections,language:String(l.lang??''),title:[l.title_prefix,l.title].filter(x=>typeof x==='string'&&x.trim()).join(' — ')};
}
export async function intakePage(term:string,page:number,signal:AbortSignal){
 const {data,error}=await supabase.rpc('cima_atlas_v2_itinerary_intake_page',{p_term:term,p_offset:page*30}).abortSignal(signal);
 if(error||!data)throw Error('Elenco itinerari non disponibile');return data as {total:number;rows:IntakeRow[]};
}
export async function intakeDetail(id:string,signal:AbortSignal){
 const {data,error}=await supabase.rpc('cima_atlas_v2_itinerary_intake_detail',{p_source:id}).abortSignal(signal);
 if(error||!data)throw Error('Scheda privata non disponibile');return data as IntakeDetail;
}
export async function intakeSource(detail:IntakeDetail):Promise<IntakeSource>{
 if(!/^atlas\/source\/sha256\/[a-f0-9]{2}\/[a-f0-9]{64}\.gz$/.test(detail.storage_key))throw Error('Archivio non valido');
 const {data,error}=await supabase.storage.from('atlas-tracks-private').download(detail.storage_key);
 if(error||!data)throw Error('Archivio non disponibile');
 const packed=await data.arrayBuffer();if(await sha(packed)!==detail.stored_sha256)throw Error('Integrità compressa non verificata');
 const raw=await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
 if(await sha(raw)!==detail.source_sha256)throw Error('Integrità originale non verificata');
 return parseIntakeSource(JSON.parse(new TextDecoder().decode(raw)),detail.external_id);
}
export async function saveIntake(id:string,head:number,patch:IntakePatch){
 const {data,error}=await supabase.rpc('cima_atlas_v2_itinerary_intake_save',{p_source:id,p_expected:head,p_patch:patch});
 if(error)throw Error(error.code==='40001'?'La scheda è stata modificata. Riaprila prima di salvare.':'Salvataggio privato non riuscito');
 if(typeof data!=='number')throw Error('Revisione non confermata');return data;
}
