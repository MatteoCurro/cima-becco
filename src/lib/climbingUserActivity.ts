/** Private climbing notes in the existing Cima Becco Supabase project.
 * Never read other users' data or publish drafts into the static atlas.
 * Postgres RLS independently enforces auth.uid() = user_id for every action.
 */
import {supabase} from './api';
import {decodeTopoPath,encodeTopoPath} from './climbingTopoPath';

export const isG1RouteId=(id:string):boolean=>
  /^cragguide:\S{3,190}$/.test(id);

function assertRouteId(id:string):void {
  if(!isG1RouteId(id))throw Error('Identificativo via non valido');
}
function assertCommonsFile(file:string):void {
  if(!file||file.length>240||file.includes('/')||file.includes('\\'))
    throw Error('Identificativo della fotografia non valido');
}
export async function loadMyClimbingTicks(userId:string):Promise<Set<string>> {
  const {data,error}=await supabase.from('climbing_route_ticks')
    .select('route_id').eq('user_id',userId);
  if(error)throw Error('Impossibile caricare le vie completate');
  return new Set((data??[]).map(row=>row.route_id as string));
}
export async function writeMyClimbingTick(userId:string,routeId:string,done:boolean):Promise<void>{
  assertRouteId(routeId);
  if(done){
    const {error}=await supabase.from('climbing_route_ticks').upsert({
      user_id:userId,route_id:routeId,climbed_at:new Date().toISOString(),
    },{onConflict:'user_id,route_id'});
    if(error)throw Error('Non è stato possibile registrare la salita');
  }else{
    const {error}=await supabase.from('climbing_route_ticks').delete()
      .eq('user_id',userId).eq('route_id',routeId);
    if(error)throw Error('Non è stato possibile togliere la spunta');
  }
}

export type MyClimbingTopoDraft = {
  user_id:string;route_id:string;commons_file:string;path:string;
  review_status:'pending_review';updated_at:string;
};
export async function loadMyClimbingTopoDraft(
  userId:string,routeId:string,commonsFile:string,
):Promise<MyClimbingTopoDraft|null>{
  assertRouteId(routeId);assertCommonsFile(commonsFile);
  const {data,error}=await supabase.from('climbing_topo_drafts')
    .select('user_id,route_id,commons_file,path,review_status,updated_at')
    .eq('user_id',userId).eq('route_id',routeId)
    .eq('commons_file',commonsFile).maybeSingle<MyClimbingTopoDraft>();
  if(error)throw Error('Impossibile recuperare la bozza della via');
  return data??null;
}
export async function saveMyClimbingTopoDraft(
  userId:string,routeId:string,commonsFile:string,encodedPath:string,
):Promise<void>{
  assertRouteId(routeId);assertCommonsFile(commonsFile);
  const points=decodeTopoPath(encodedPath);
  if(points.length<2||encodeTopoPath(points)!==encodedPath)
    throw Error('Tracciato fotografico non valido');
  const {error}=await supabase.from('climbing_topo_drafts').upsert({
    user_id:userId,route_id:routeId,commons_file:commonsFile,
    path:encodedPath,review_status:'pending_review',
    updated_at:new Date().toISOString(),
  },{onConflict:'user_id,route_id,commons_file'});
  if(error)throw Error('Salvataggio della bozza non riuscito');
}
