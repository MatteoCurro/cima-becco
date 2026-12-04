import { canonicalClaimScope, type ClaimScope } from './organizationClaimRequest';
import { type Target } from './editorialCms';

const BASE = import.meta.env.BASE_URL;
export type EditorialDestination =
  | {mode:'catalog'} | {mode:'invalid'}
  | {mode:'target';scope:ClaimScope};

export function readEditorialDestination(search: string): EditorialDestination {
  const params=new URLSearchParams(search);
  const kinds=params.getAll('tipo'),ids=params.getAll('scheda');
  if (!kinds.length&&!ids.length) return {mode:'catalog'};
  if (kinds.length!==1||ids.length!==1||(kinds[0]!=='gym'&&kinds[0]!=='cai')) return {mode:'invalid'};
  const scope={kind:kinds[0],atlasId:ids[0]} satisfies ClaimScope;
  return canonicalClaimScope(scope) ? {mode:'target',scope} : {mode:'invalid'};
}

export function editorialAdminHref(scope?:ClaimScope):string {
  const path=BASE+'amministrazione/';
  return scope ? path+'?'+new URLSearchParams({tipo:scope.kind,scheda:scope.atlasId}) : path;
}

/** Only an active canonical registry row may supply the public slug, never the URL input. */
export function editorialDossierHref(target:Target):string|null {
  if(!target.active||!canonicalClaimScope({kind:target.kind,atlasId:target.atlas_id})||
     !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(target.slug)||target.slug.length>160) return null;
  return BASE+(target.kind==='gym'?'palestre/':'sezioni-cai/')+target.slug+'/';
}

export const DOSSIER_MANAGEMENT_ENABLED=import.meta.env.VITE_ORG_DOSSIER_MANAGEMENT_ENABLED==='true';
export function dossierManagementHref(scope:ClaimScope):string {
  return BASE+'gestione/?'+new URLSearchParams({tipo:scope.kind,scheda:scope.atlasId});
}
