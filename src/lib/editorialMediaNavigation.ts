import {editorialAdminHref} from '../lib/editorialNavigation';
import {canonicalClaimScope} from './organizationClaimRequest';
export const EDITORIAL_MEDIA_ENABLED=import.meta.env.VITE_EDITORIAL_MEDIA_ENABLED==='true';

const validGym=(id:string)=>canonicalClaimScope({kind:'gym',atlasId:id});

export function editorialMediaHref(gymId?:string){
  const search=new URLSearchParams({vista:'media'});
  if(gymId&&validGym(gymId))search.set('palestra',gymId);
  return editorialAdminHref()+'?'+search;
}

export function readEditorialMediaView(search:string):{gymId?:string}|null{
  const params=new URLSearchParams(search);
  if(params.getAll('vista').length!==1||params.get('vista')!=='media')return null;
  if(params.size===1)return {};
  const ids=params.getAll('palestra');
  return params.size===2&&ids.length===1&&validGym(ids[0])?{gymId:ids[0]}:null;
}

export const isEditorialMediaView=(search:string)=>readEditorialMediaView(search)!==null;
