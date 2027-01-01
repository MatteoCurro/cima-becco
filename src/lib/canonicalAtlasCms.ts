import {supabase,SUPABASE_CONFIGURED} from './api';
import {catalogIdentity,editorialCatalogCategory,type EditorialCatalogCategory} from './editorialCatalogRegistry.mjs';
import type {GenericEditorialKind,RevisionTarget} from './editorialCms';
export const genericAtlasCmsEnabled=()=>import.meta.env.VITE_ATLAS_GENERIC_CMS_ENABLED==='true';
const categories:Record<GenericEditorialKind,EditorialCatalogCategory>={trail:'trail',summit:'summit',ferrata:'ferrata',settlement:'village',municipality:'village',climbing_crag:'climbing',climbing_sector:'climbing',climbing_route:'climbing',lake:'lake',pass:'pass',trekking:'trek',ski_tour:'ski',alpine_route:'alpine',person:'person'};
export function genericKindCategory(kind:unknown):EditorialCatalogCategory|null{
 return typeof kind==='string'&&Object.hasOwn(categories,kind)?categories[kind as GenericEditorialKind]:null;
}
export type GenericScope={kind:GenericEditorialKind;id:string};
function validScope(kind:unknown,id:unknown):GenericScope|null{
 const category=genericKindCategory(kind);
 return category&&catalogIdentity(category,kind,id)?{kind:kind as GenericEditorialKind,id:id as string}:null;
}
export function readGenericEditorialScope(search:string):GenericScope|null{
 if(!genericAtlasCmsEnabled())return null;
 const p=new URLSearchParams(search),k=p.getAll('entita'),ids=p.getAll('id');
 if(k.length!==1||ids.length!==1||p.has('tipo')||p.has('scheda'))return null;
 const scope=validScope(k[0],ids[0]);
 return scope&&p.get('categoria')===genericKindCategory(scope.kind)?scope:null;
}
export function genericEditorialHref(scope:{kind:string;id:string}){
 const validated=validScope(scope.kind,scope.id);
 if(!validated)throw Error('Identità non valida');
 return import.meta.env.BASE_URL+'amministrazione/?'+new URLSearchParams({categoria:genericKindCategory(validated.kind)!,entita:validated.kind,id:validated.id});
}
export async function readGenericTargets(scopes:readonly {kind:string;id:string}[],signal:AbortSignal):Promise<RevisionTarget[]>{
 if(!genericAtlasCmsEnabled()||!SUPABASE_CONFIGURED||!scopes.length||signal.aborted)return [];
 if(scopes.length>100||scopes.some(s=>!validScope(s.kind,s.id)))throw Error('Identità non valide');
 const {data,error}=await supabase.rpc('cima_cms_atlas_active_targets',{p_keys:scopes}).abortSignal(signal);
 if(signal.aborted)return [];
 if(error||!Array.isArray(data))throw Error('Anagrafica editoriale non disponibile');
 const keys=new Set(scopes.map(s=>s.kind+':'+s.id));
 return data.flatMap((row:any):RevisionTarget[]=>{
   const scope=validScope(row?.kind,row?.atlas_id);
   if(!scope||!keys.has(scope.kind+':'+scope.id)||typeof row.display_name!=='string'||!row.display_name.trim()||
     editorialCatalogCategory(row.path)!==genericKindCategory(scope.kind))return [];
   return [{kind:scope.kind,atlas_id:scope.id,display_name:row.display_name,slug:'',path:row.path,active:true}];
 });
}
export function currentGenericDossierPath(){
 if(!genericAtlasCmsEnabled())return null;
 const base=import.meta.env.BASE_URL,path=window.location.pathname;
 if(!path.startsWith(base))return null;
 const relative='/'+path.slice(base.length);
 const category=editorialCatalogCategory(relative);
 return category&&!['refuge','bivouac','gym','cai'].includes(category)?relative:null;
}
