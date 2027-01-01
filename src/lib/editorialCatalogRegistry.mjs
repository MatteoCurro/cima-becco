/** Canonical published paths only. This registry is shared by the build and admin UI.
 * It describes navigation, never write authorization. */
export const EDITORIAL_CATALOG_CATEGORIES = {
  trail:{label:'Sentieri',icon:'route'},
  summit:{label:'Cime',icon:'mountain'},
  ferrata:{label:'Ferrate',icon:'quickdraw'},
  refuge:{label:'Rifugi',icon:'hut'},
  bivouac:{label:'Bivacchi',icon:'shelter'},
  village:{label:'Paesi',icon:'map-pin'},
  climbing:{label:'Falesie',icon:'mountain'},
  gym:{label:'Palestre',icon:'quickdraw'},
  cai:{label:'Sezioni CAI',icon:'target'},
  lake:{label:'Laghi',icon:'map-pin'},
  pass:{label:'Passi',icon:'mountain'},
  trek:{label:'Trekking',icon:'route'},
  ski:{label:'Scialpinismo',icon:'snow'},
  alpine:{label:'Vie alpinistiche',icon:'mountain'},
  itinerary:{label:'Itinerari',icon:'route'},
  person:{label:'Alpinisti',icon:'mountain'}
};
const segments={route:'trail',cime:'summit',ferrate:'ferrata',rifugi:'refuge',bivacchi:'bivouac',
  comuni:'village',borghi:'village',paesi:'village',falesie:'climbing',palestre:'gym',
  'sezioni-cai':'cai',laghi:'lake',passi:'pass',trekking:'trek','sci-alpinismo':'ski','vie-alpinistiche':'alpine',itinerari:'itinerary',alpinisti:'person'};
export function editorialCatalogCategory(path) {
  if(typeof path!=='string'||!/^\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)+\/$/.test(path))return null;
  const parts=path.slice(1,-1).split('/');
  const category=Object.hasOwn(segments,parts[0])?segments[parts[0]]:null;
  if(!category)return null;
  if(parts.length===2)return category;
  if(category==='climbing'&&parts.length===4&&['vie','settori'].includes(parts[2]))return category;
  if(category==='lake'&&parts.length===3&&['identificati','censiti'].includes(parts[1]))return category;
  if(category==='ferrata'&&parts.length===4&&parts[1]==='fonti'&&parts[2]==='cortina')return category;
  if(category==='trek'&&parts.length===3&&/^(tappa|variante)-/.test(parts[2]))return category;
  return null;
}
export function catalogName(title,seo,jsonLd) {
  const graph=Array.isArray(jsonLd?.['@graph'])?jsonLd['@graph']:[];
  const entity=graph.find(node=>node?.name&&node['@type']!=='WebPage'&&node['@type']!=='BreadcrumbList');
  return [seo?.name,entity?.name,jsonLd?.name,graph.find(node=>node?.name)?.name,title]
    .filter(value=>typeof value==='string'&&value.trim()).map(value=>value.replace(/\s*[|·]\s*Cima Becco\s*$/i,'').trim())
    .find(value=>value.length>0&&value.length<=280)??null;
}

/** Identity is supplied by the already reconciled source record, never inferred
 * from a name or SEO path. Category is UI grouping, not entity kind. */
const identityCategories={trail:'trail',summit:'summit',ferrata:'ferrata',refuge:'refuge',bivouac:'bivouac',
  settlement:'village',municipality:'village',climbing_crag:'climbing',climbing_sector:'climbing',
  climbing_route:'climbing',gym:'gym',cai:'cai',lake:'lake',pass:'pass',trekking:'trek',ski_tour:'ski',alpine_route:'alpine',itinerary:'itinerary',person:'person'};
const idPattern=/^[A-Za-z0-9][A-Za-z0-9_.:/-]{1,199}$/;
const aliasPattern=/^[a-z][a-z0-9_.-]{0,40}:[A-Za-z0-9][A-Za-z0-9_.:/-]{0,199}$/;
export function catalogIdentity(category,kind,id,aliases=[]){
  if(!Object.hasOwn(identityCategories,kind)||identityCategories[kind]!==category||
     typeof id!=='string'||!idPattern.test(id)||!Array.isArray(aliases)||
     aliases.some(x=>typeof x!=='string'||!aliasPattern.test(x)))return null;
  return {kind,id,aliases:[...new Set(aliases)].sort()};
}
export function catalogTerritory(...values){
  const parts=values.flat().filter(x=>typeof x==='string'&&x.trim()&&x.length<=160)
    .map(x=>x.trim());
  return [...new Set(parts)].join(' · ').slice(0,280)||null;
}
export function sourceIdentityAliases(sourceIds={}){
  const aliases=[];
  if(/^[1-9]\d*$/.test(String(sourceIds.geonames??'')))aliases.push('geonames:'+sourceIds.geonames);
  if(/^Q[1-9]\d*$/.test(String(sourceIds.wikidata??''))&&sourceIds.wikidataVerifiedBy)aliases.push('wikidata:'+sourceIds.wikidata);
  if(/^(node|way|relation)\/[1-9]\d*$/.test(String(sourceIds.osm??''))&&sourceIds.osmVerifiedBy)aliases.push('osm:'+sourceIds.osm);
  if(/^\d{6}$/.test(String(sourceIds.istat??'')))aliases.push('istat:'+sourceIds.istat);
  return aliases;
}
/** One release projection. Conflicting identities are withheld, but their public
 * dossiers stay consultable. No automatic merging or editorial authorization. */
export function finalizeEditorialCatalog(input){
  const occurrences=new Map();
  const keys=i=>['identity:'+i.kind+':'+i.id,...i.aliases.map(alias=>'source:'+alias)];
  for(const row of input)if(row.identity&&!row.archive)
    for(const key of keys(row.identity))occurrences.set(key,(occurrences.get(key)??0)+1);
  const collisions=[];
  const rows=input.map(row=>{
    if(row.archive)return {...row,identity:null};
    if(row.identity&&keys(row.identity).some(key=>occurrences.get(key)>1)){
      collisions.push({path:row.path,reason:'identity_or_source_collision'});
      return {...row,identity:null};
    }
    return row;
  });
  const counts={};
  for(const row of rows){
    const c=counts[row.category]??={total:0,identified:0,archive:0,unresolved:0};
    c.total++;if(row.archive)c.archive++;else if(row.identity)c.identified++;else c.unresolved++;
  }
  return {version:1,rows,identityAudit:{counts,collisions}};
}
export function catalogMatches(row,term){
  const normalize=x=>String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('it-IT');
  return normalize(row.name+' '+(row.territory??'')).includes(normalize(term.trim()));
}
