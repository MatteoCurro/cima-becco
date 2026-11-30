/** Isomorphic URLs: stable record ID, readable label. G1 route and sector
 * dossiers intentionally use the existing /falesie/ document (HTTP 200).
 * Only site dossiers receive generated static paths; never expose G0.
 */
export function climbingSlugPart(value) {
  return String(value||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'')
    .toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,65).replace(/-+$/,'');
}
export function climbingSiteSlug(row) {
  if(row.kind!=='site')throw Error('Only site IDs have static G1 dossier URLs');
  const token=String(row.id||'').replace(/^cragguide:/,'').replace(/[^a-zA-Z0-9-]+/g,'-').toLowerCase();
  if(!token||token.length>95)throw Error('Invalid climbing source ID for permalink');
  return (climbingSlugPart(row.name)||'falesia')+'-'+token;
}
export function climbingRecordPath(row) {
  return row.kind==='site'
    ? 'falesie/'+climbingSiteSlug(row)+'/'
    : 'falesie/?record='+encodeURIComponent(row.id);
}
export function climbingIdFromPath(rows,pathname,base='/') {
  const normalized=pathname.startsWith(base)?pathname.slice(base.length):pathname.replace(/^\/+/, '');
  const match=normalized.match(/^falesie\/([a-z0-9-]+)\/?$/);
  if(!match)return null;
  const site=rows.find(r=>r.kind==='site'&&climbingSiteSlug(r)===match[1]);
  return site?site.id:null;
}
