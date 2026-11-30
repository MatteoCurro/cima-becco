/** Personal completion diary is independent from official Atlas identities and GPX.
 * The API never exposes individual users, and anonymous counts require explicit opt-in.
 */
import {supabase} from './api';

export type AtlasCompletionKind='trail'|'ferrata';
export type PublicCompletionKind=AtlasCompletionKind|'climbing_route';
export type AtlasCompletionRow={
  entity_kind:AtlasCompletionKind;entity_id:string;completed_at:string;count_public:boolean;
};
export type ClimbingCompletionRow={
  route_id:string;climbed_at:string;count_public:boolean;
};
const valid=(id:string)=>typeof id==='string'&&id.length>=2&&id.length<=200&&
  !/[\x00-\x1F\x7F]/.test(id);
function checkId(id:string){if(!valid(id))throw Error('Identificativo attività non valido');}

export async function loadMyAtlasCompletions(userId:string):Promise<AtlasCompletionRow[]>{
  const {data,error}=await supabase.from('atlas_completed_ticks')
    .select('entity_kind,entity_id,completed_at,count_public')
    .eq('user_id',userId).order('completed_at',{ascending:false});
  if(error)throw Error('Impossibile leggere i percorsi completati');
  return (data??[]) as AtlasCompletionRow[];
}
export async function loadMyClimbingCompletions(userId:string):Promise<ClimbingCompletionRow[]>{
  const {data,error}=await supabase.from('climbing_route_ticks')
    .select('route_id,climbed_at,count_public')
    .eq('user_id',userId).order('climbed_at',{ascending:false});
  if(error)throw Error('Impossibile leggere le salite');
  return (data??[]) as ClimbingCompletionRow[];
}
export async function writeAtlasCompletion(
  userId:string,kind:AtlasCompletionKind,entityId:string,done:boolean,
):Promise<void>{
  checkId(entityId);
  if(done){
    const {error}=await supabase.from('atlas_completed_ticks').upsert({
      user_id:userId,entity_kind:kind,entity_id:entityId,
      completed_at:new Date().toISOString(),
    },{onConflict:'user_id,entity_kind,entity_id'});
    if(error)throw Error('Salvataggio completamento non riuscito');
  }else{
    const {error}=await supabase.from('atlas_completed_ticks').delete()
      .eq('user_id',userId).eq('entity_kind',kind).eq('entity_id',entityId);
    if(error)throw Error('Rimozione completamento non riuscita');
  }
}
export async function setAtlasCountConsent(
  userId:string,kind:AtlasCompletionKind,entityId:string,enabled:boolean,
):Promise<void>{
  checkId(entityId);
  const {data,error}=await supabase.from('atlas_completed_ticks')
    .update({count_public:enabled}).eq('user_id',userId)
    .eq('entity_kind',kind).eq('entity_id',entityId).select('entity_id');
  if(error||!data?.length)throw Error('Preferenza di condivisione non salvata');
}
export async function setClimbingCountConsent(
  userId:string,routeId:string,enabled:boolean,
):Promise<void>{
  checkId(routeId);
  if(!routeId.startsWith('cragguide:'))throw Error('Identificativo via non valido');
  const {data,error}=await supabase.from('climbing_route_ticks')
    .update({count_public:enabled}).eq('user_id',userId)
    .eq('route_id',routeId).select('route_id');
  if(error||!data?.length)throw Error('Preferenza di condivisione non salvata');
}
/** Public table contains only positive totals from users who opted in,
 * never usernames or route histories. A missing row means 0 or no consent. */
export async function loadPublicCompletionCounts(
  kind:PublicCompletionKind, ids:readonly string[],
):Promise<Map<string,number>>{
  const unique=[...new Set(ids.filter(valid))];
  const result=new Map<string,number>();
  for(let offset=0;offset<unique.length;offset+=80){
    const {data,error}=await supabase.from('atlas_completion_counts')
      .select('entity_id,people').eq('entity_kind',kind)
      .in('entity_id',unique.slice(offset,offset+80));
    if(error)throw Error('Conteggi community non disponibili');
    for(const row of data??[]){
      if(Number.isInteger(row.people)&&row.people>0)result.set(row.entity_id,row.people);
    }
  }
  return result;
}
