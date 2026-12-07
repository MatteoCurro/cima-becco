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
  trek:{label:'Trekking',icon:'route'}
};
const segments={route:'trail',cime:'summit',ferrate:'ferrata',rifugi:'refuge',bivacchi:'bivouac',
  comuni:'village',borghi:'village',paesi:'village',falesie:'climbing',palestre:'gym',
  'sezioni-cai':'cai',laghi:'lake',passi:'pass',trekking:'trek'};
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
