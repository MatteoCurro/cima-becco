export const summitSlugBase=name=>String(name??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,100).replace(/-+$/,'');
export const summitCollisionSlug=p=>summitSlugBase(p.name)+'-'+String(p.facts.elevation).replace(/\./g,'-')+'m-'+Math.round(p.lat*100000)+'-'+Math.round(p.lon*100000);
/** Public, minimal C2C summit record. The original source documents are private. */
function c2cLegacyAlias(e){
 const gn=e?.sourceIds?.geonames;
 if(typeof gn!=='string'||!/^[1-9]\d*$/.test(gn))return null;
 const alias=e.slugAliases?.[0];
 const match=typeof alias==='string'&&/^gn([1-9]\d*)-m?\d+xm?\d+$/.exec(alias);
 return match&&match[1]===gn?alias:null;
}
export function validC2cSummit(e){
 const source=e?.sourceIds?.camptocamp;
 const p=e?.geo?.point;
 const h=e?.facts?.elevationM;
 return typeof source==='string'&&/^[1-9]\d*$/.test(source)&&e.id==='c2c:waypoint:'+source&&e.kind==='summit'&&typeof e.slug==='string'&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(e.slug)&&!/^c2c-[1-9]\d*$/.test(e.slug)&&Array.isArray(e.slugAliases)&&(
  e.sourceIds.geonames===undefined?e.slugAliases.length===1&&e.slugAliases[0]==='c2c-'+source:
  !!c2cLegacyAlias(e)&&e.slugAliases.length===2&&e.slugAliases[1]==='c2c-'+source)&&typeof e.name==='string'&&e.name.trim().length>0&&e.name.length<=280&&Number.isFinite(p?.lat)&&p.lat>=35&&p.lat<=49&&Number.isFinite(p?.lng)&&p.lng>=5&&p.lng<=19&&Number.isFinite(h?.value)&&h.value>0&&h.value<5000&&h.sourceId===e.id&&h.sourceUrl==='https://www.camptocamp.org/waypoints/'+source&&h.licence==='CC BY-SA 3.0'&&e.quality?.gate==='G1'&&e.quality.seoIndexable===false&&typeof e.shortSummary==='string'&&e.shortSummary.length>0&&e.shortSummary.length<=2000&&!/https?:\/\/|(?:^|\n)\s*(?:fonte|crediti|licenza)\s*:/i.test(e.shortSummary);
}
export function c2cSummitFromPayload(p,description,slug=summitSlugBase(p.name)){
 const source=String(p?.id??'').match(/^c2c:waypoint:([1-9]\d*)$/)?.[1];
 if(!source||p.source!=='camptocamp'||p.sourceUrl!=='https://api.camptocamp.org/waypoints/'+source||p.kind!=='summit'||p.facts?.waypoint_type!=='summit')throw Error('C2C source contract');
 const elevation=p.facts.elevation,lat=p.lat,lng=p.lon,name=p.name;
 const text=typeof description==='string'&&description.trim()?description.trim():name+' raggiunge una quota riportata di '+elevation+' m s.l.m. Il punto geografico individua la cima e non rappresenta un itinerario di accesso.';
 const sourceUrl='https://www.camptocamp.org/waypoints/'+source;
 return {id:p.id,kind:'summit',subtype:'mountain',name,slug,slugAliases:['c2c-'+source],sourceIds:{camptocamp:source},geo:{point:{lat,lng},sourceUrl},facts:{elevationM:{value:elevation,unit:'m',method:'reported',sourceId:p.id,sourceUrl,licence:'CC BY-SA 3.0'}},shortSummary:text,description:text,quality:{gate:'G1',seoIndexable:false,reviewRequired:false},media:[],textSources:[],relations:[]};
}
export function c2cSummitRows(release){
 const rows=release?.c2cEntities;
 if(rows===undefined)return [];
 if(!Array.isArray(rows)||rows.some(e=>!validC2cSummit(e))||new Set(rows.map(e=>e.id)).size!==rows.length||new Set(rows.map(e=>e.slug)).size!==rows.length||new Set(rows.flatMap(e=>e.slugAliases)).size!==rows.reduce((n,e)=>n+e.slugAliases.length,0)||rows.some(e=>e.sourceIds.geonames&&(release.entities??[]).some(g=>g.sourceIds?.geonames===e.sourceIds.geonames)))throw Error('Invalid C2C summit release');
 return rows;
}
