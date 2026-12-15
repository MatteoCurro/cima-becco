import {supabase} from './api';
import type {RevisionTarget} from './editorialCms';
export const DRAFT_KINDS=['climbing_crag','climbing_sector','climbing_route','person','first_ascent','summit','lake','pass','settlement','municipality','refuge','bivouac','trail','ferrata','trekking'] as const;
export type DraftKind=typeof DRAFT_KINDS[number];
const labels:Record<string,string>={climbing_crag:'Falesia',climbing_sector:'Settore',climbing_route:'Via di arrampicata',person:'Alpinista',first_ascent:'Ascensione storica',summit:'Cima',lake:'Lago',pass:'Passo',settlement:'Paese',municipality:'Comune',itinerary:'Itinerario',ski_tour:'Scialpinismo',alpine_route:'Via alpinistica',trail:'Sentiero',trekking:'Trekking',refuge:'Rifugio',bivouac:'Bivacco',ferrata:'Ferrata',gym:'Palestra',cai:'Sezione CAI'};
export const kindLabel=(kind:string)=>labels[kind]??kind;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function uuidFromAtlasId(id:string){const value=id.startsWith('cimabecco:')?id.slice('cimabecco:'.length):'';return uuid.test(value)?value:null;}
export function draftHref(id?:string){return import.meta.env.BASE_URL+'amministrazione/?'+new URLSearchParams({vista:'bozze',anteprima:'v2',...(id?{bozza:id}:{})});}
export type DraftRow={entity_id:string;kind:DraftKind;atlas_id:string;display_name:string;path:string;publication_state:'draft'};
export async function createDraft(v:{kind:DraftKind;name:string;parent:string|null;note:string;lat:number|null;lon:number|null;grade:string|null}){
 const {data,error}=await supabase.rpc('cima_atlas_v2_create_draft',{p_kind:v.kind,p_name:v.name,p_parent:v.parent,p_note:v.note,p_lat:v.lat,p_lon:v.lon,p_grade:v.grade});
 if(error||!data)throw Error(error?.message??'Creazione non riuscita');
 return data as DraftRow;
}
export async function draftPage(term:string,page:number,signal:AbortSignal){
 const {data,error}=await supabase.rpc('cima_atlas_v2_draft_page',{p_term:term,p_offset:page*30}).abortSignal(signal);
 if(error||!data)throw Error('Elenco bozze non disponibile');
 return data as {total:number;rows:DraftRow[]};
}
export async function draftTarget(id:string,signal:AbortSignal){
 if(!uuid.test(id))throw Error('Identità non valida');
 const {data,error}=await supabase.rpc('cima_atlas_v2_draft_target',{p_entity:id}).abortSignal(signal);
 if(error||!data)throw Error('Bozza non disponibile');
 return data as RevisionTarget;
}
export function relationOptions(from:string,to:string){
 const values=['related_to'];
 if(['trail','ferrata','trekking','itinerary'].includes(to))values.push('access_via');
 if(['municipality','settlement'].includes(to))values.push('located_in');
 if(['refuge','bivouac','gym','cai'].includes(from))values.push('serves');
 if(from==='person'&&['municipality','settlement'].includes(to))values.push('born_in');
 if(from==='person'&&to==='first_ascent')values.push('participant_in');
 if(from==='first_ascent'&&to==='summit')values.push('ascension_of');
 if(from==='first_ascent'&&['climbing_route','ferrata','trail','trekking','itinerary'].includes(to))values.push('ascension_via');
 if(['summit','climbing_route','itinerary'].includes(from)&&to==='person')values.push('first_ascended_by');
 if(['climbing_route','ferrata','itinerary'].includes(from)&&to==='person')values.push('opened_by');
 return values;
}
