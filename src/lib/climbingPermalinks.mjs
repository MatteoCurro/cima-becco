/** Shared canonical climbing permalink registry: Node build + browser use ONE algorithm.
 * Stable source IDs remain internal and never leak provider names into slugs.
 * Non-G1 entities are not passed to this helper or published.
 */
export function climbingSlug(name) {
  const cleaned=String(name||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'')
    .toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
  return cleaned.slice(0,76).replace(/-+$/,'') || 'senza-nome';
}
function suffix(id){
  let hash=2166136261;
  for(let i=0;i<id.length;i++)hash=Math.imul(hash^id.charCodeAt(i),16777619);
  return (hash>>>0).toString(36).padStart(7,'0').slice(0,6);
}
export function buildClimbingPermalinks(records) {
  const byId=new Map(records.map(r=>[r.id,r]));
  const siteOf=new Map();
  function siteId(id){
    if(siteOf.has(id))return siteOf.get(id);
    const visited=new Set();
    let cursor=id;
    while(cursor&&!visited.has(cursor)){
      visited.add(cursor);
      const current=byId.get(cursor);
      if(!current)break;
      if(current.kind==='site'){siteOf.set(id,current.id);return current.id;}
      cursor=current.parentId;
    }
    siteOf.set(id,null);return null;
  }
  const manualId=id=>/^cimabecco:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id);
  const scopeNames=new Map();
  for(const r of records){
    const sid=siteId(r.id);
    if(!sid||manualId(r.id))continue;
    const scope=r.kind==='site'?'sites':
      (r.kind==='route'?'route:':'sector:')+sid;
    const base=climbingSlug(r.permalinkName??r.name);
    const key=scope+'|'+base;
    scopeNames.set(key,(scopeNames.get(key)||0)+1);
  }
  const leaf=new Map();
  for(const r of records){
    const sid=siteId(r.id);
    if(!sid)continue;
    if(manualId(r.id)){leaf.set(r.id,'scheda-'+r.id.slice('cimabecco:'.length));continue;}
    const scope=r.kind==='site'?'sites':
      (r.kind==='route'?'route:':'sector:')+sid;
    const base=climbingSlug(r.permalinkName??r.name);
    leaf.set(r.id,base+(scopeNames.get(scope+'|'+base)>1?'-'+suffix(r.id):''));
  }
  const rows=[];
  for(const r of records){
    const sid=siteId(r.id);
    if(!sid||!leaf.has(r.id))continue;
    const site=leaf.get(sid);
    const path=r.kind==='site'?'/falesie/'+site+'/':
      '/falesie/'+site+'/'+(r.kind==='route'?'vie':'settori')+'/'+leaf.get(r.id)+'/';
    rows.push({id:r.id,kind:r.kind,siteId:sid,slug:leaf.get(r.id),path,
      name:r.name,parentId:r.parentId});
  }
  const byPath=new Map(),byRecord=new Map();
  for(const row of rows){
    if(byPath.has(row.path)||byRecord.has(row.id))
      throw new Error('Collision of vetted climbing permalinks: '+row.path);
    byPath.set(row.path,row);byRecord.set(row.id,row);
  }
  return {rows,byPath,byRecord};
}
