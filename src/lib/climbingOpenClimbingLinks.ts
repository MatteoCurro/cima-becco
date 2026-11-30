/** Verified OpenClimbing parent relations from the G1 manual photo-topo crosswalk.
 * Links are navigation to ORIGINAL additional media, never automatic permissions
 * or assertions that a candidate route/photo is mapped in Cima Becco.
 */
const documented:Readonly<Record<string,number>>={
 'cragguide:/crags/castel-badia-sonnenburg':19324830,
 'cragguide:/crags/landro':19307265,
 'cragguide:/crags/sass-de-stria':19317832,
 'cragguide:/crags/pietra-di-bismantova':18772922,
};
export function openClimbingPhotoGalleryUrl(siteId:string|undefined):string|null{
 if(!siteId)return null;
 const relation=documented[siteId];
 return relation?'https://openclimbing.org/relation/'+relation+'/climbing':null;
}
