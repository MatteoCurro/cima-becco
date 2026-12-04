import {supabase} from './api';
import {invalidateGymGallery} from './gymGalleryPresentation';
import type {EditorialCoverAdapter, EditorialCoverSnapshot} from './editorialMediaCover';
import {canonicalClaimScope} from './organizationClaimRequest';

/**
 * Used only by the lazy Media screen behind the site's existing is-admin gate.
 * The two existing RPCs enforce this permission again at the database.
 */
export const editorialCoverAdapter: EditorialCoverAdapter = {
  async load(atlasId,signal) {
    if (!canonicalClaimScope({kind:'gym',atlasId})) throw Error('Palestra non valida.');
    const {data,error} = await supabase.rpc('cima_gym_gallery_admin_get',{p_atlas_id:atlasId}).abortSignal(signal);
    if (error || !data || !Array.isArray(data.inventory) || !Array.isArray(data.history))
      throw Error('Inventario foto non verificabile.');
    return data as EditorialCoverSnapshot;
  },
  async save(request) {
    if (!canonicalClaimScope({kind:'gym',atlasId:request.p_atlas_id}))
      return {data:null,error:{code:'22023'}};
    const {data,error} = await supabase.rpc('cima_gym_gallery_admin_save',request);
    return {data:typeof data==='string'?data:null,error:error ? {code:error.code} : null};
  },
};

export function editorialCoverCommitted(atlasId:string) { invalidateGymGallery(atlasId); }
