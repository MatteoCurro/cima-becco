/** Private climbing notes in the existing Cima Becco Supabase project.
 * Never read other users' data or publish drafts into the static atlas.
 * Postgres RLS independently enforces auth.uid() = user_id for every action.
 */
import {supabase} from './api';
import {decodeTopoPath,encodeTopoPath} from './climbingTopoPath';
import {fromLegacyTopoPath,legacyTopoPathFromV2,validatePhotoTopoV2,
  type PhotoTopoDraftV2} from './climbingTopoV2';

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

/** M3: owner-only photo draft index. Existing v1 rows are lifted in memory;
 * they are never rewritten until the owner explicitly saves an edit.
 */
export type MyTopoDraftVersion={
  document:PhotoTopoDraftV2;revision:number;reviewStatus:string;
};
export type MyTopoRevision={
  revision:number;document:PhotoTopoDraftV2;createdAt:string;
};
export async function listMyTopoPhotoDrafts(
  userId:string,commonsFile:string,assetVersion='',
):Promise<Map<string,MyTopoDraftVersion>>{
  assertCommonsFile(commonsFile);
  const {data:rows,error}=await supabase.from('climbing_topo_drafts')
    .select('route_id,commons_file,path,topo_revision,review_status')
    .eq('user_id',userId).eq('commons_file',commonsFile);
  if(error)throw Error('Impossibile recuperare le bozze fotografiche');
  const {data:versions,error:versionError}=await supabase
    .from('climbing_topo_draft_revisions')
    .select('route_id,revision,document')
    .eq('user_id',userId).eq('commons_file',commonsFile)
    .order('revision',{ascending:false});
  if(versionError)throw Error('Impossibile leggere lo storico delle bozze');
  const latest=new Map<string,{revision:number;document:unknown}>();
  for(const entry of versions??[]){
    if(typeof entry.route_id==='string'&&!latest.has(entry.route_id))
      latest.set(entry.route_id,{revision:Number(entry.revision),document:entry.document});
  }
  const output=new Map<string,MyTopoDraftVersion>();
  for(const row of rows??[]){
    if(!isG1RouteId(row.route_id))continue;
    const saved=latest.get(row.route_id);
    const doc=saved?validatePhotoTopoV2(saved.document):
      fromLegacyTopoPath({routeId:row.route_id,commonsFile,
        path:row.path,assetVersion});
    if(doc.routeId!==row.route_id||doc.commonsFile!==commonsFile)
      throw Error('Identità della bozza in conflitto con il database');
    output.set(row.route_id,{document:doc,
      revision:Number(row.topo_revision??0),reviewStatus:row.review_status});
  }
  return output;
}
export async function listMyTopoRevisions(
  userId:string,routeId:string,commonsFile:string,
):Promise<MyTopoRevision[]>{
  assertRouteId(routeId);assertCommonsFile(commonsFile);
  const {data,error}=await supabase.from('climbing_topo_draft_revisions')
    .select('revision,document,created_at').eq('user_id',userId)
    .eq('route_id',routeId).eq('commons_file',commonsFile)
    .order('revision',{ascending:false}).limit(30);
  if(error)throw Error('Storico delle revisioni non disponibile');
  return (data??[]).map(row=>({revision:Number(row.revision),
    document:validatePhotoTopoV2(row.document),createdAt:String(row.created_at)}));
}
export async function saveMyClimbingTopoV2(
  doc:PhotoTopoDraftV2,expectedRevision:number,
):Promise<number>{
  const verified=validatePhotoTopoV2(doc);
  assertRouteId(verified.routeId);assertCommonsFile(verified.commonsFile);
  if(!Number.isInteger(expectedRevision)||expectedRevision<0)throw Error('Revisione non valida');
  const path=legacyTopoPathFromV2(verified);
  const {data,error}=await supabase.rpc('save_climbing_topo_v2',{
    p_route_id:verified.routeId,p_commons_file:verified.commonsFile,
    p_path:path,p_document:verified,p_expected_revision:expectedRevision,
  });
  if(error)throw Error(/revision conflict|already reviewed/i.test(error.message)
    ?'La bozza è stata modificata altrove o revisionata: ricarica prima di salvare.'
    :'Salvataggio della bozza e della revisione non riuscito');
  const revision=Number(data);
  if(!Number.isInteger(revision)||revision<=expectedRevision)
    throw Error('Il server non ha confermato una revisione nuova');
  return revision;
}
