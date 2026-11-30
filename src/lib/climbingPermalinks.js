/** Public display URLs never expose provider IDs. The source IDs remain
 * immutable in the data model and are never altered for presentation.
 * Static pages are limited to G1 sites; routes/sectors use /falesie/ (HTTP 200).
 */
export function climbingSlugPart(value) {
  return String(value||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'')
    .toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,65).replace(/-+$/,'');
}
/** FNV-1a 64-bit over immutable entity ID, opaque, deterministic on Node/browser.
 * No site/provider name leaks into public URL. Build checks for collisions.
 */
export function climbingRecordToken(row){
  if(!row || typeof row.id!=='string'||!row.id)throw Error('Missing immutable climbing record ID');
  let hash=0xcbf29ce484222325n;
  for(const char of row.id){
    hash^=BigInt(char.codePointAt(0));
    hash=BigInt.asUintN(64,hash*0x100000001b3n);
  }
  return hash.toString(16).padStart(16,'0');
}
export function climbingSiteSlug(row) {
  if(row.kind!=='site')throw Error('Only site IDs have static G1 dossier URLs');
  return (climbingSlugPart(row.name)||'falesia')+'-'+climbingRecordToken(row);
}
export function climbingRecordPath(row) {
  return row.kind==='site'
    ? 'falesie/'+climbingSiteSlug(row)+'/'
    : 'falesie/?record='+climbingRecordToken(row);
}
export function climbingIdFromPath(rows,pathname,base='/') {
  const normalized=pathname.startsWith(base)?pathname.slice(base.length):pathname.replace(/^\/+/, '');
  const match=normalized.match(/^falesie\/([a-z0-9-]+)\/?$/);
  if(!match)return null;
  const site=rows.find(r=>r.kind==='site'&&climbingSiteSlug(r)===match[1]);
  return site?site.id:null;
}
export function climbingIdFromRecordParam(rows,value) {
  // Legacy links with true source IDs continue to work but are no longer minted.
  const target=String(value||'');
  if(!target)return null;
  const found=rows.find(r=>r.id===target||climbingRecordToken(r)===target);
  return found?found.id:null;
}
