import {supabase,SUPABASE_CONFIGURED} from './api';
import {editorialCatalogCategory} from './editorialCatalogRegistry.mjs';
export const canonicalFavoritesEnabled=()=>import.meta.env.VITE_CANONICAL_FAVORITES_ENABLED==='true';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// Existing route/place hearts retain their UX until an explicit alias cutover.
const kinds={gym:['gym','Palestra'],cai:['cai','Sezione CAI'],ferrata:['ferrata','Ferrata'],climbing_crag:['climbing','Falesia'],climbing_sector:['climbing','Settore'],climbing_route:['climbing','Via'],lake:['lake','Lago'],pass:['pass','Passo'],municipality:['village','Comune'],trekking:['trek','Trekking'],person:['person','Alpinista'],first_ascent:['first_ascent','Prima ascensione']} as const;
export type FavoriteKind=keyof typeof kinds;
export type CanonicalFavorite={entity_id:string;kind:FavoriteKind;display_name:string;path:string};
export function canonicalKindLabel(kind:FavoriteKind){return kinds[kind][1];}
export function isCanonicalFavoriteId(id:unknown):id is string{return typeof id==='string'&&uuid.test(id);}
function pathCategory(path:string){
 if(/^\/alpinisti\/[a-zA-Z0-9_-]+\/$/.test(path))return 'person';
 if(/^\/prime-ascensioni\/[a-zA-Z0-9_-]+\/$/.test(path))return 'first_ascent';
 return editorialCatalogCategory(path);
}
export function readCanonicalFavorite(raw:unknown):CanonicalFavorite|null{
 const r=raw as Partial<CanonicalFavorite>|null;
 if(!r||!isCanonicalFavoriteId(r.entity_id)||typeof r.kind!=='string'||!Object.hasOwn(kinds,r.kind)||
   typeof r.display_name!=='string'||!r.display_name.trim()||r.display_name.length>280||
   typeof r.path!=='string'||pathCategory(r.path)!==kinds[r.kind][0])return null;
 return {entity_id:r.entity_id,kind:r.kind,display_name:r.display_name,path:r.path};
}
export function canonicalEntityHref(row:CanonicalFavorite){return import.meta.env.BASE_URL+row.path.slice(1);}
export function currentFavoritePath(){
 if(!canonicalFavoritesEnabled())return null;
 const base=import.meta.env.BASE_URL,path=window.location.pathname;
 if(!path.startsWith(base))return null;
 const relative='/'+path.slice(base.length),category=pathCategory(relative);
 return category&&Object.values(kinds).some(x=>x[0]===category)?relative:null;
}
export async function readFavoriteAtPath(path:string,signal:AbortSignal){
 if(!SUPABASE_CONFIGURED||!canonicalFavoritesEnabled())return null;
 const {data,error}=await supabase.from('cima_atlas_entities').select('entity_id,kind,display_name,path').eq('path',path).abortSignal(signal).maybeSingle();
 if(error||signal.aborted)return null;
 return readCanonicalFavorite(data);
}
export async function readCanonicalFavoriteDetails(userId:string,ids:readonly string[],signal:AbortSignal){
 if(!canonicalFavoritesEnabled()||!SUPABASE_CONFIGURED||!ids.length)return [];
 const rows:{id:string;entity:CanonicalFavorite|null;shared:boolean}[]=[];
 for(let i=0;i<ids.length;i+=100){
   const part=ids.slice(i,i+100).filter(isCanonicalFavoriteId);
   if(!part.length||signal.aborted)continue;
   const [entities,shares]=await Promise.all([
     supabase.from('cima_atlas_entities').select('entity_id,kind,display_name,path').in('entity_id',part).abortSignal(signal),
     supabase.from('saved_items').select('slug,is_shared').eq('user_id',userId).eq('kind','entity').in('slug',part).abortSignal(signal),
   ]);
   if(entities.error||shares.error)throw Error('Preferiti non disponibili');
   const map=new Map((entities.data??[]).map(readCanonicalFavorite).filter((x):x is CanonicalFavorite=>Boolean(x)).map(x=>[x.entity_id,x]));
   for(const row of shares.data??[])if(part.includes(row.slug))rows.push({id:row.slug,entity:map.get(row.slug)??null,shared:row.is_shared===true});
 }
 return rows;
}
export async function setCanonicalFavoriteShared(userId:string,id:string,shared:boolean){
 if(!canonicalFavoritesEnabled()||!isCanonicalFavoriteId(id))throw Error('Preferito non disponibile');
 const {data,error}=await supabase.from('saved_items').update({is_shared:shared}).eq('user_id',userId).eq('kind','entity').eq('slug',id).select('is_shared').maybeSingle();
 if(error||data?.is_shared!==shared)throw Error('Visibilità non confermata');
}
export async function readPublicCanonicalFavorites(userId:string):Promise<CanonicalFavorite[]>{
 if(!canonicalFavoritesEnabled()||!isCanonicalFavoriteId(userId))return [];
 const {data,error}=await supabase.rpc('cima_public_canonical_favorites',{p_user_id:userId});
 if(error||!Array.isArray(data))return [];
 return data.map(readCanonicalFavorite).filter((x):x is CanonicalFavorite=>Boolean(x));
}
