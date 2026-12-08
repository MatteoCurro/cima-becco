import { DATA_BASE } from './venues';
import { editorialCatalogCategory,EDITORIAL_CATALOG_CATEGORIES,catalogIdentity,type CatalogIdentity,type EditorialCatalogCategory } from './editorialCatalogRegistry.mjs';
import {editorialAdminHref,editorialDossierHref} from './editorialNavigation';
import {listShelterEditorialTargets} from './shelterEditorial';
import {supabase} from './api';
import {canonicalClaimScope} from './organizationClaimRequest';
import type {Target} from './editorialCms';
import {genericAtlasCmsEnabled,readGenericTargets,genericEditorialHref,genericKindCategory} from './canonicalAtlasCms';

export type PublicEditorialRow={category:EditorialCatalogCategory;name:string;path:string;archive:boolean;identity?:CatalogIdentity|null;territory?:string|null};
export function readCatalogCategory(search:string):EditorialCatalogCategory|null {
  const keys=new URLSearchParams(search).getAll('categoria');
  return keys.length===1&&Object.prototype.hasOwnProperty.call(EDITORIAL_CATALOG_CATEGORIES,keys[0])
    ?keys[0] as EditorialCatalogCategory:null;
}
export type PublicCatalogStatus='all'|'current'|'archive';
export function publicCatalogHref(category:EditorialCatalogCategory,term='',page=0,status:PublicCatalogStatus='all'):string {
  const params=new URLSearchParams({categoria:category});
  if(term.trim())params.set('q',term.trim().slice(0,100));
  if(page>0&&Number.isSafeInteger(page))params.set('pagina',String(page+1));
  if(status!=='all')params.set('stato',status);
  return import.meta.env.BASE_URL+'amministrazione/?'+params;
}
export function readPublicCatalogQuery(search:string) {
  const p=new URLSearchParams(search),page=Number(p.get('pagina')??1);
  const value=p.get('stato');const status:PublicCatalogStatus=value==='current'||value==='archive'?value:'all';
  return {term:(p.get('q')??'').slice(0,100),page:Number.isSafeInteger(page)&&page>=1&&page<=100000?page-1:0,status};
}
export function parsePublicEditorialCatalog(raw:unknown):PublicEditorialRow[] {
  const doc=raw as {version?:unknown;rows?:unknown};
  if(doc?.version!==1||!Array.isArray(doc.rows))throw Error('Catalogo non disponibile');
  const seen=new Set<string>();
  const identities=new Set<string>();
  return doc.rows.map((item:PublicEditorialRow)=>{
    if(!item||typeof item.name!=='string'||!item.name.trim()||item.name.length>280||
      typeof item.archive!=='boolean'||editorialCatalogCategory(item.path)!==item.category||!item.category||
      seen.has(item.path))throw Error('Catalogo non valido');
    if(item.territory!=null&&(typeof item.territory!=='string'||item.territory.length>280))throw Error('Territorio non valido');
    if(item.identity!=null){
      const identity=catalogIdentity(item.category,item.identity.kind,item.identity.id,item.identity.aliases);
      if(item.archive||!identity)throw Error('Identità non valida');
      // A stale or inconsistent projection must never produce ambiguous edit links.
      const keys=['identity:'+identity.kind+':'+identity.id,...identity.aliases.map(alias=>'source:'+alias)];
      if(keys.some(key=>identities.has(key)))throw Error('Identità ambigua nel catalogo');
      for(const key of keys)identities.add(key);
    }
    seen.add(item.path);return item;
  });
}
export async function readPublicEditorialCatalog(signal:AbortSignal){
  const res=await fetch(DATA_BASE+'/atlas/editorial-catalog-v1.json',{signal});
  if(!res.ok)throw Error('Catalogo non disponibile');
  return parsePublicEditorialCatalog(await res.json());
}
/** A public permalink is not an edit capability. Resolve only existing, active
 * targets for the current page; server RPCs remain authoritative for writes. */
export async function readVisibleEditorialTargets(category:EditorialCatalogCategory,rows:readonly PublicEditorialRow[],signal:AbortSignal) {
  const map=new Map<string,string>();
  const eligible=rows.filter(row=>!row.archive&&row.identity!==null);
  const paths=new Map(eligible.map(row=>[row.path,row.identity]));
  if(!eligible.length||signal.aborted)return map;
  let targets:Target[]=[];
  if(category==='refuge'||category==='bivouac')targets=await listShelterEditorialTargets(category,undefined,eligible.map(row=>row.path.split('/')[2]));
  else if(category==='cai'||category==='gym'){
    const slugs=eligible.map(row=>row.path.split('/')[2]);
    if(slugs.length){
      const result=await supabase.from('cima_org_targets').select('kind,atlas_id,display_name,slug,active')
        .eq('kind',category).eq('active',true).in('slug',slugs).abortSignal(signal);
      if(result.error||!Array.isArray(result.data))throw Error('Anagrafica editoriale non disponibile');
      targets=(result.data as Target[]).filter(row=>row.kind===category&&row.active&&canonicalClaimScope({kind:category,atlasId:row.atlas_id}));
    }
  }
  if(genericAtlasCmsEnabled()&&!['refuge','bivouac','cai','gym'].includes(category)){
    const requested=eligible.flatMap(row=>row.identity&&genericKindCategory(row.identity.kind)===category?[{kind:row.identity.kind,id:row.identity.id}]:[]);
    if(requested.length){
      const generic=await readGenericTargets(requested,signal);
      for(const row of generic){
        const path=row.path;
        const identity=path?paths.get(path):undefined;
        if(path&&identity&&identity.kind===row.kind&&identity.id===row.atlas_id)
          map.set(path,genericEditorialHref({kind:row.kind,id:row.atlas_id}));
      }
    }
  }
  if(signal.aborted)return new Map<string,string>();
  for(const row of targets){
    if(row.kind!==category||row.active!==true)continue;
    const url=editorialDossierHref(row);
    const path=url?'/'+url.slice(import.meta.env.BASE_URL.length):null;
    const identity=path?paths.get(path):undefined;
    if(path&&paths.has(path)&&(!identity||(identity.kind===row.kind&&identity.id===row.atlas_id)))map.set(path,editorialAdminHref({kind:row.kind,atlasId:row.atlas_id}));
  }
  return map;
}
