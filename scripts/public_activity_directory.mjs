/** Public directories: reuse rendered route URLs; never create a second identity. */
import {existsSync,mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {personPermalink} from '../src/lib/personPermalink.mjs';
const cutover=JSON.parse(readFileSync(new URL('./route_catalog_cutover_v1.json',import.meta.url),'utf8'));
const c2cTypes=JSON.parse(readFileSync(new URL('./route_catalog_c2c_types_v1.json',import.meta.url),'utf8'));
const sourceTypes=new Map(c2cTypes.records.map(x=>[x.id,x]));
const loopComponentName=name=>/\b(?:tappa|allacc\w*|raccord\w*|collegamento|innesto|chiusura dell.anello|bivio)\b|\bda\b.{2,100}\ba\b|\bvariante\b|\banello di besozzo\s*-\s*[^/]+\/[^/]+/i.test(name);
export function reviewedOsmItinerary(r,reviews=cutover.reviews){
 const approval=reviews.find(x=>x.slug===r.slug);
 if(!approval||(approval.sourceName&&approval.mode==='anello'&&loopComponentName(approval.sourceName))||(approval.sourceName&&r.name!==approval.sourceName)||r.activity!=='hike'||r.source!=='curated'||r.country!=='Italy'||r.licence!=='ODbL 1.0 · © OpenStreetMap contributors'||r.sourceUrl!=='https://www.openstreetmap.org/relation/'+r.slug.slice(11)||!Array.isArray(r.coordinates)||r.coordinates.length!==approval.pointCount)return null;
 const shape=[r.coordinates.map(p=>p.slice(0,2))];
 const sha=createHash('sha256').update(JSON.stringify(shape)).digest('hex');
 return sha===approval.xySha256?approval:null;
}
const ferrataReview=JSON.parse(readFileSync(new URL('./route_catalog_ferrata_v1.json',import.meta.url),'utf8'));
/** Source-named OSM ferrate remain original route identities and GPX. */
export function osmFerrataRows(routes,dist,reviews=ferrataReview){
 const index=new Map(reviews.map(x=>[x.slug,x]));const rows=[];const seen=new Set();
 for(const r of routes){
  const a=index.get(r.slug);
  if(!a||(a.sourceName&&r.name!==a.sourceName)||seen.has(r.slug)||r.source!=='curated'||r.country!=='Italy'||r.licence!=='ODbL 1.0 · © OpenStreetMap contributors'||r.sourceUrl!=='https://www.openstreetmap.org/relation/'+r.slug.slice(11)||!Array.isArray(r.coordinates)||r.coordinates.length!==a.pointCount||!existsSync(join(dist,'route',r.slug,'index.html')))continue;
  const xy=[r.coordinates.map(p=>p.slice(0,2))];
  if(createHash('sha256').update(JSON.stringify(xy)).digest('hex')!==a.xySha256)continue;
  const point=r.coordinates[0];if(!Array.isArray(point)||!Number.isFinite(point[0])||!Number.isFinite(point[1])||Math.abs(point[0])>180||Math.abs(point[1])>85)continue;
  seen.add(r.slug);rows.push({slug:r.slug,name:r.name,coordinate:[point[0],point[1]]});
 }
 return rows.sort((a,b)=>a.name.localeCompare(b.name,'it'));
}
export function writeOsmFerrataProjection(routes,dist){
 const rows=osmFerrataRows(routes,dist);mkdirSync(join(dist,'data','atlas'),{recursive:true});
 writeFileSync(join(dist,'data','atlas','ferrate-osm-source-v1.json'),JSON.stringify({schema:'cimabecco.ferrate-osm-source.v1',rows}));
 return rows.length;
}
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeUrl=url=>typeof url==='string'&&/^https:\/\/[^\s@"<>]+$/.test(url);
const safeSlug=s=>typeof s==='string'&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s);
const normalize=s=>String(s??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
export const directories=[['itinerari','Itinerari'],['sci-alpinismo','Scialpinismo'],['vie-alpinistiche','Vie alpinistiche'],['alpinisti','Alpinisti']];
export function activityRows(kind,c2c,legacy,dist){
 const prefix=kind==='ski_tour'?'sci-alpinismo':kind==='alpine_route'?'vie-alpinistiche':'itinerari';
 const rows=[],seen=new Set(),geom=new Set();
 const fp=points=>{
  if(!Array.isArray(points)||points.length<2)return '';
  const array=points.map(p=>p.slice(0,2).map(n=>Number(n).toFixed(5)).join(','));
  const a=array.join(';'),b=array.slice().reverse().join(';');return a<b?a:b;
 };
 const add=(r,shape,first=shape?.[0])=>{
  if(seen.has(r.path)||!existsSync(join(dist,r.path.slice(1),'index.html')))return;
  const fingerprint=fp(shape);
  if(fingerprint&&geom.has(fingerprint))return;
  if(fingerprint)geom.add(fingerprint);
  const validPoint=p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=180&&Math.abs(p[1])<=85;
  if(!validPoint(first))return;
  const preview=Array.isArray(shape)&&shape.length>1&&shape.every(validPoint)?shape.filter((_,i)=>i===0||i===shape.length-1||i%Math.max(1,Math.ceil(shape.length/36))===0).map(p=>[+p[0].toFixed(6),+p[1].toFixed(6)]):undefined;
  seen.add(r.path);rows.push({...r,coordinate:[first[0],first[1]],...(preview?{preview}:{})});
 };
 let held=0;
 for(const r of c2c.filter(r=>r.kind===kind)){
  if(!/^c2c:route:[1-9]\d*$/.test(r.id??''))continue;
  if(kind==='itinerary'&&/\b(mountain?\s?bike|mtb|bicicletta|vtt|velo\s?tout\s?terrain)\b/i.test(normalize(r.name))){held++;continue;}
  const type=kind==='itinerary'?sourceTypes.get(r.id):null;
  const routeType=type&&type.sourceSha256===r.source?.sourceSha256?type.routeType:undefined;
  add({id:r.id,name:r.name,...(routeType?{routeType}:{}),path:'/'+prefix+'/'+r.slug+'/',gpxPath:'data/atlas/c2c-route-gpx/c2c-'+r.id.split(':').at(-1)+'.gpx',source:'Camptocamp',distance:r.geometryFacts?.distanceM,gain:r.geometryFacts?.elevationAvailable?r.geometryFacts.gainM:null,difficulty:r.reported?.hiking_rating??r.reported?.ski_rating??r.reported?.global_rating??'',kind},r.segments?.length===1?r.segments[0]:null,r.segments?.[0]?.[0]);
 }
 if(kind==='itinerary')for(const r of legacy){
  if(!safeSlug(r.slug)||r.activity!=='hike'||r.source!=='curated'||!Array.isArray(r.coordinates)||r.coordinates.length<2)continue;
  const memo=/^memo-anpi-[1-9]\d*$/.test(r.slug)&&r.licence==='MEMO – ANPI · CC BY 4.0';
  const rpe=/^rpe-piemonte-[a-z0-9]{2,13}$/.test(r.slug)&&r.licence==='Regione Piemonte · CC BY 4.0'&&r.loop===true;
  const proposed=r.proposalKind==='closed-loop'&&r.loop===true&&typeof r.proposalStart?.label==='string'&&safeUrl(r.proposalStart?.source)&&Array.isArray(r.proposalLegs)&&r.proposalLegs.length>=2;
  const reviewed=reviewedOsmItinerary(r);
  if(!memo&&!rpe&&!proposed&&!reviewed)continue;
  add({id:r.slug,legacySlug:r.slug,name:r.name,path:'/route/'+r.slug+'/',source:proposed?'Anello proposto · partenza documentata':memo?'MEMO / ANPI':reviewed?'OpenStreetMap':'Regione Piemonte',...(reviewed?.mode==='anello'?{routeType:'loop',trackClosure:reviewed.trackClosure??'unknown'}:{}),distance:r.distanceM,gain:r.elevationAvailable?r.gainM:null,difficulty:r.caiDifficulty??'',kind:proposed?'proposed':'documented',start:proposed?r.proposalStart.label:null},r.coordinates);
 }
 return {rows:rows.sort((a,b)=>a.name.localeCompare(b.name,'it')),held};
}
/** Generated index projections are not another source catalog. Preserve existing
 * canonical dossier URLs and load exactly ONE original GPX when selected. */
function writeProjection(dist,path,rows){
 const target=join(dist,'data','atlas','activity-'+path+'-v1.json');
 mkdirSync(join(dist,'data','atlas'),{recursive:true});
 writeFileSync(target,JSON.stringify({schema:'cimabecco.activity-index.v1',kind:path,rows}));
}
export function renderRouteDirectory({kind,rows,site,page,crumbs,dist}){
 const prefix=kind==='ski_tour'?'sci-alpinismo':kind==='alpine_route'?'vie-alpinistiche':'itinerari',title=directories.find(([p])=>p===prefix)[1];
 const description=kind==='itinerary'?'Escursioni documentate con traccia, distinte dalla rete dei singoli sentieri.':'Percorsi documentati con dati tecnici e GPX originali convertiti.';
 writeProjection(dist,prefix,rows);
 // Same build entry and SEO fallback as all other V1 indices. No directory JS/CSS.
 page({path:prefix+'/',title:title+' | Cima Becco',description,noindex:true,jsonLd:{'@context':'https://schema.org','@type':'CollectionPage',name:title,url:site+'/'+prefix+'/'},
  body:crumbs([[title]])+'<h1>'+esc(title)+'</h1><p>'+esc(description)+'</p><ul>'+rows.map(r=>'<li><a href="'+esc(site+r.path)+'">'+esc(r.name)+'</a></li>').join('')+'</ul>'});
}
const roles=new Set(['alpinista','scialpinista','arrampicatore','guida alpina']);
export function selectPublicMountaineers(people){
 const seen=new Set(),out=[];
 for(const p of people){
  if(!/^Q[1-9]\d*$/.test(p.qid??'')||p.id!=='person:'+p.qid||p.quality?.gate!=='G1'||p.editorialStatus!=='linked'||typeof p.name!=='string'||!p.name.trim()||seen.has(p.qid))continue;
  const labels=[...new Set((p.roles??[]).map(r=>r.label).filter(r=>roles.has(r)))];if(!labels.length)continue;
  seen.add(p.qid);out.push({...p,mountaineerRoles:labels});
 }
 return out.sort((a,b)=>a.name.localeCompare(b.name,'it'));
}
/**
 * Link only to a published town whose canonical identity agrees with the
 * source relation. Never turn a toponym into a guessed internal permalink.
 * Historical ascent candidates are not a public relation projection.
 */
export function mountaineerRows(people,municipalities=[]){
 const byTownSlug=new Map(municipalities.filter(t=>t.kind==='municipality'&&t.id&&t.slug&&t.name)
  .map(t=>[t.slug,t]));
 return selectPublicMountaineers(people).map(p=>{
  const portrait=(p.media??[]).find(m=>m.kind==='photo'&&m.personQid===p.qid&&m.subjectVerified&&m.reuseAllowed&&m.portraitCandidate&&m.author&&m.licence&&[m.url,m.sourceUrl,m.licenceUrl].every(safeUrl));
  const bio=(p.textSources??[]).find(x=>x.text===p.biography&&safeUrl(x.sourceUrl)&&x.author&&/^CC BY(?:-SA)? [34]\.0$/.test(x.licence??''));
  // Only fully resolved public municipality links may be shown as places.
  const relationTypes=new Set(['born_in','resided_in','worked_in']);
  const relations=(p.relations??[]).filter(r=>{
   if(!r.verified||!relationTypes.has(r.type)||r.target?.kind!=='municipality')return false;
   const town=byTownSlug.get(r.target.slug);
   const sourceClaim=r.type==='born_in' ? ':P19' : r.type==='resided_in' ? ':P551' : ':P937';
   return Boolean(town&&town.id===r.target.id&&town.name===r.target.name&&
    typeof r.sourceId==='string'&&r.sourceId.startsWith('wikidata:')&&r.sourceId.endsWith(sourceClaim));
  }).map(r=>({type:r.type,target:{id:r.target.id,name:r.target.name,
   href:'/comuni/'+encodeURIComponent(r.target.slug)+'/'}}));
  const uniqueRelations=[...new Map(relations.map(r=>[r.type+':'+r.target.id,r])).values()];
  const places=[...new Set(uniqueRelations.map(r=>r.target.name))];
  return {id:p.qid,name:p.name,roles:p.mountaineerRoles,places,relations:uniqueRelations,
   ...(typeof p.description==='string'&&p.descriptionLicence==='CC0'?{description:p.description}:{}),
   ...(portrait?{portrait:{url:portrait.url,author:portrait.author,licence:portrait.licence,licenceUrl:portrait.licenceUrl,sourceUrl:portrait.sourceUrl}}:{}),
   ...(bio?{bio:{text:bio.text,author:bio.author,licence:bio.licence,sourceUrl:bio.sourceUrl,originalLanguage:bio.originalLanguage}}:{}),
   ...(safeUrl(p.wikidataUrl)?{wikidataUrl:p.wikidataUrl}:{}),...(safeUrl(p.wikipediaUrl)?{wikipediaUrl:p.wikipediaUrl}:{})};
 });
}
export function renderMountaineerDirectory({people,municipalities=[],site,page,crumbs,dist,editorialDescription=()=>null}){
 const rows=mountaineerRows(people,municipalities).map(p=>{const approved=editorialDescription('wikidata:'+p.id);return typeof approved==='string'&&approved.trim()&&approved.length<=2000?{...p,editorialDescription:approved}:p;});
 writeProjection(dist,'alpinisti',rows);
 const links=rows.map(p=>({p,href:personPermalink(p.name,p.id)})).filter(x=>x.href);
 const personSchema=p=>({'@type':'Person','@id':site+personPermalink(p.name,p.id)+'#entity',name:p.name,jobTitle:p.roles.join(', ')});
 page({path:'alpinisti/',title:'Alpinisti e storia della montagna | Cima Becco',description:'Alpinisti, guide alpine, arrampicatori e scialpinisti documentati con biografie e legami territoriali.',noindex:true,
  jsonLd:{'@context':'https://schema.org','@type':'CollectionPage',name:'Alpinisti',url:site+'/alpinisti/',mainEntity:{'@type':'ItemList',numberOfItems:links.length,itemListElement:links.map(({p})=>personSchema(p))}},
  body:crumbs([['Alpinisti']])+'<h1>Alpinisti</h1><ul>'+links.map(({p,href})=>'<li id="wikidata-'+p.id.toLowerCase()+'"><a href="'+esc(site+href)+'">'+esc(p.name)+'</a> · '+esc(p.roles.join(', '))+'</li>').join('')+'</ul>'});
 for(const {p,href} of links){
  const born=p.relations.find(r=>r.type==='born_in')?.target;
  const approved=p.editorialDescription;
  const summary=approved||p.description||p.bio?.text||p.name+' · '+p.roles.join(', ');
  const relationLabel={born_in:'Paese natale documentato',resided_in:'Residenza storica documentata',worked_in:'Luogo di attività documentato'};
  page({path:href.slice(1),title:p.name+' · '+p.roles.join(', ')+' | Cima Becco',description:summary,
    atlas:{kind:'person',id:'wikidata:'+p.id,name:p.name,territory:p.places},
    noindex:true,seo:{kind:'person',name:p.name,approvedDescription:approved,roles:p.roles,birthPlace:born,image:p.portrait?.url,sameAs:[p.wikidataUrl,p.wikipediaUrl].filter(Boolean)},
    image:p.portrait?.url,jsonLd:{'@context':'https://schema.org','@type':'WebPage',name:p.name,url:site+href},
    body:crumbs([['Alpinisti',site+'/alpinisti/'],[p.name]])+'<h1>'+esc(p.name)+'</h1><p>'+esc(p.roles.join(' · '))+'</p>'+
      ((approved||p.description)?'<p>'+esc(approved||p.description)+'</p>':'')+(p.portrait?'<figure><img src="'+esc(p.portrait.url)+'" alt="'+esc('Ritratto di '+p.name)+'" loading="lazy"></figure>':'')+
      (p.bio?.text?'<h2>Biografia</h2><p>'+esc(p.bio.text)+'</p>':'')+
      (p.relations.length?'<h2>Luoghi documentati</h2><ul>'+p.relations.map(r=>'<li><a href="'+esc(site+r.target.href)+'">'+esc(r.target.name)+'</a> · '+esc(relationLabel[r.type])+'</li>').join('')+'</ul>':'')+
      '<p><a href="'+site+'/fonti-e-crediti/">Fonti e crediti</a></p>'});
 }

 return rows.length;
}
