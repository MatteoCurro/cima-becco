import { canonicalClaimScope, type ClaimScope } from './organizationClaimRequest';
import { type Target, type EditorialKind } from './editorialCms';

import {canonicalShelterEditorialScope,isShelterEditorialKind,type ShelterEditorialScope} from './shelterEditorial';

export type EditorialScope=ClaimScope|ShelterEditorialScope;
export function canonicalEditorialScope(scope:EditorialScope){
  return isShelterEditorialKind(scope.kind)?canonicalShelterEditorialScope(scope.kind,scope.atlasId):canonicalClaimScope(scope as ClaimScope);
}

const BASE = import.meta.env.BASE_URL;
export type EditorialDestination =
  | {mode:'catalog'} | {mode:'invalid'}
  | {mode:'target';scope:ClaimScope};

export function readEditorialDestination(search: string): EditorialDestination {
  const params=new URLSearchParams(search);
  const kinds=params.getAll('tipo'),ids=params.getAll('scheda');
  if (!kinds.length&&!ids.length) return {mode:'catalog'};
  if (kinds.length!==1||ids.length!==1||(kinds[0]!=='gym'&&kinds[0]!=='cai'&&kinds[0]!=='refuge')) return {mode:'invalid'};
  const scope={kind:kinds[0],atlasId:ids[0]} satisfies ClaimScope;
  return canonicalClaimScope(scope) ? {mode:'target',scope} : {mode:'invalid'};
}

export type AtlasEditorialDestination = EditorialDestination | {mode:'target';scope:ShelterEditorialScope};
export function readAtlasEditorialDestination(search:string):AtlasEditorialDestination {
  const params=new URLSearchParams(search), kinds=params.getAll('tipo'),ids=params.getAll('scheda');
  if(kinds.length===1&&ids.length===1&&canonicalShelterEditorialScope(kinds[0],ids[0]))
    return {mode:'target',scope:{kind:kinds[0],atlasId:ids[0]}};
  return readEditorialDestination(search);
}

export function readEditorialCatalogKind(search:string):EditorialKind|null {
  const params=new URLSearchParams(search);
  const types=params.getAll('categoria');
  const kind=types.length===1?types[0]:null;
  return kind==='cai'||kind==='gym'||kind==='refuge'||kind==='bivouac'?kind:null;
}
export function editorialCatalogHref(kind:EditorialKind):string {
  return BASE+'amministrazione/?'+new URLSearchParams({categoria:kind});
}

export function editorialAdminHref(scope?:EditorialScope):string {
  const path=BASE+'amministrazione/';
  return scope ? path+'?'+new URLSearchParams({tipo:scope.kind,scheda:scope.atlasId}) : path;
}

/** Only an active canonical registry row may supply the public slug, never the URL input. */
export function editorialDossierHref(target:Target):string|null {
  if(!target.active||!(target.kind==='refuge'?canonicalClaimScope({kind:'refuge',atlasId:target.atlas_id}):canonicalEditorialScope({kind:target.kind,atlasId:target.atlas_id}))||
     !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(target.slug)||target.slug.length>160) return null;
  return BASE+(target.kind==='gym'?'palestre/':target.kind==='cai'?'sezioni-cai/':target.kind==='refuge'?'rifugi/':'bivacchi/')+target.slug+'/';
}

export const DOSSIER_MANAGEMENT_ENABLED=import.meta.env.VITE_ORG_DOSSIER_MANAGEMENT_ENABLED==='true';
export function dossierManagementHref(scope:ClaimScope):string {
  return BASE+'#account/gestisci?'+new URLSearchParams({tipo:scope.kind,scheda:scope.atlasId});
}
