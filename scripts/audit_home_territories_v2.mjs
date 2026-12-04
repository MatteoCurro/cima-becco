// Standalone geographic prototype. No writes, network, publishing, runtime or SEO integration.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const RAD = Math.PI / 180;
const EXTRA = new Set(['cai', 'gym']);
const cmp = (a,b) => a < b ? -1 : a > b ? 1 : 0;
const point = p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) &&
  p[0] >= -180 && p[0] <= 180 && p[1] >= -90 && p[1] <= 90;
const placePoint = p => p && [p.lng ?? p.lon, p.lat];
export function distance(a,b) {
  const dlat=(b[1]-a[1])*RAD,dlng=(b[0]-a[0])*RAD;
  const h=Math.sin(dlat/2)**2+Math.cos(a[1]*RAD)*Math.cos(b[1]*RAD)*Math.sin(dlng/2)**2;
  return 12742.0176*Math.asin(Math.min(1,Math.sqrt(h)));
}
// A conservative upper bound for every geometry vertex pair (including extrema not shown as pins).
// Bounding-box spans are measured on the closest parallel to the equator and along a meridian.
// This intentionally may reject a diagonal/concave scene near the cap, never under-fit by clipping.
export function bounds(vertices) {
  let w=180,s=90,e=-180,n=-90;
  for (const [x,y] of vertices) {w=Math.min(w,x);e=Math.max(e,x);s=Math.min(s,y);n=Math.max(n,y);}
  const nearestEquator=s>=0?s:n<=0?n:0;
  const width=(e-w)*RAD*6371.0088*Math.cos(nearestEquator*RAD);
  const height=(n-s)*RAD*6371.0088;
  return { bbox:[w,s,e,n], diameterKm:Math.hypot(width,height) };
}
const turn=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);
function hull(vertices) {
  const s=vertices.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1]);const lo=[],hi=[];
  for(const p of s){while(lo.length>1&&turn(lo.at(-2),lo.at(-1),p)<=0)lo.pop();lo.push(p);}
  for(const p of s.toReversed()){while(hi.length>1&&turn(hi.at(-2),hi.at(-1),p)<=0)hi.pop();hi.push(p);}
  return lo.length>1?lo.slice(0,-1).concat(hi.slice(0,-1)):lo;
}
function inHull(p,h){
  if(h.length===1)return distance(p,h[0])<0.005;
  if(h.length===2)return Math.abs(turn(h[0],h[1],p))<1e-10 &&
    p.every((v,i)=>v>=Math.min(h[0][i],h[1][i])-1e-8&&v<=Math.max(h[0][i],h[1][i])+1e-8);
  return h.every((o,i)=>turn(o,h[(i+1)%h.length],p)>=-1e-10);
}

const size=.06, cell=p=>[Math.floor(p[0]/size),Math.floor(p[1]/size)];
function grid(rows){
  const cells=new Map();for(const e of rows){const key=cell(e.point).join(':');if(!cells.has(key))cells.set(key,[]);cells.get(key).push(e);}
  return (p,km)=>{
    const [x,y]=cell(p),sy=Math.ceil(km/(111*size)),sx=Math.ceil(km/(111*size*Math.cos((Math.abs(p[1])+0.2)*RAD)));
    const out=[];for(let i=x-sx;i<=x+sx;i++)for(let j=y-sy;j<=y+sy;j++)
      for(const row of cells.get(i+':'+j)||[])if(distance(p,row.point)<=km)out.push(row);
    return out;
  };
}
const rootKey=e=>e.groupId || e.id;
const vv=e=>e.sceneExtremes || e.geometry || [e.point];
const pairKey=(a,b)=>[a,b].sort(cmp).join('\u0000');
const quality=e=>({G2:1, G1:.73, public_curated:.8, public_catalogue:.68}[e.tier]??.55);
const bboxSimilarity=(a,b)=>{
  const area=(q)=>Math.max(0,q[2]-q[0])*Math.max(0,q[3]-q[1]);
  const intersection=area([Math.max(a[0],b[0]),Math.max(a[1],b[1]),Math.min(a[2],b[2]),Math.min(a[3],b[3])]);
  return intersection/(area(a)+area(b)-intersection||1);
};
const typeFor=es=>{
  const k=new Set(es.map(e=>e.kind));
  if(k.has('gym')&&k.has('town'))return 'urbano_e_montano';
  if(k.has('crag')&&(es[0].kind==='crag'||es.filter(e=>e.kind==='crag').length>=2))return 'arrampicata';
  if(k.has('summit')&&(k.has('refuge')||k.has('bivacco')||k.has('ferrata')))return 'alta_montagna';
  if(k.has('town')&&k.has('route'))return 'vallata';
  if(k.has('route')||k.has('lake'))return 'escursionismo';
  return 'territorio';
};
function score(es,diam,pairs){
  const diversity=new Set(es.map(e=>e.kind)).size;
  const elev=es.map(e=>e.elevationM).filter(Number.isFinite);
  const relief=elev.length>1?Math.max(...elev)-Math.min(...elev):0;
  const landscape=Math.min(1,relief/1100*.55+es.filter(e=>['summit','lake','crag','refuge','bivacco','ferrata'].includes(e.kind)).length*.16);
  let links=0;for(let i=0;i<es.length;i++)for(let j=i+1;j<es.length;j++)links+=Number(pairs.has(pairKey(es[i].id,es[j].id)));
  return Math.round(100*(.30*(1-diam/15)+.20*Math.min(1,diversity/4)+.20*landscape+
    .15*Math.min(1,links/2)+.10*es.reduce((s,e)=>s+quality(e),0)/es.length+
    .05*Math.min(1,es.reduce((s,e)=>s+(e.richness??0),0)/es.length/4)));
}
export function compose(input, audit={}) {
  const rejected={};const reject=k=>rejected[k]=(rejected[k]??0)+1;
  const rows=[];const ids=new Set();
  for(const e of input.slice().sort((a,b)=>cmp(a.id,b.id)||cmp(a.href,b.href))){
    if(ids.has(e.id)){reject('duplicate_identity');continue;}
    if(!point(e.point)){reject('bad_point');continue;}
    if(e.countsAsRoute && (!e.geometry||e.geometry.length<2||!e.geometry.every(point))){reject('missing_complete_geometry');continue;}
    if(e.geometry && bounds(e.geometry).diameterKm>15){reject('geometry_over_15_km');continue;}
    ids.add(e.id);rows.push(e.geometry?{...e,sceneExtremes:hull([...e.geometry,e.point])}:e);
  }
  const pairs=new Set(rows.flatMap(e=>(e.relatedIds||[]).filter(v=>ids.has(v)&&v!==e.id).map(v=>pairKey(e.id,v))));
  const get=grid(rows);
  const candidates=[];
  for(const anchor of rows.filter(e=>!EXTRA.has(e.kind))){
    const near=get(anchor.point,15).filter(e=>e.id!==anchor.id&&!EXTRA.has(e.kind));
    let best=null;
    for(const limit of [8,12,15]){
      const chosen=[anchor], roots=new Set([rootKey(anchor)]);let vertices=vv(anchor).slice();
      if(bounds(vertices).diameterKm>limit)continue;
      while(chosen.length<7){
        const kinds=new Map();for(const e of chosen)kinds.set(e.kind,(kinds.get(e.kind)||0)+1);
        const here=near.filter(e=>!roots.has(rootKey(e))).map(e=>{
          const dist=distance(anchor.point,e.point);
          const link=chosen.some(p=>pairs.has(pairKey(p.id,e.id)));
          return {e,link,order:Number(link)*8+(kinds.has(e.kind)?0:4)+(quality(e)*2)+Math.min(e.richness??0,4)*.35-dist*.52-(kinds.get(e.kind)||0)*1.5};
        }).sort((a,b)=>b.order-a.order||cmp(a.e.id,b.e.id));
        const add=here.find(({e})=>bounds([...vertices,...vv(e)]).diameterKm<=limit);
        if(!add)break;
        chosen.push(add.e);roots.add(rootKey(add.e));vertices.push(...vv(add.e));
      }
      if(chosen.length<3)continue;
      // Do not widen a successful compact scene merely to add elements.
      // Frontier 12–15 km needs an explicit link, 8–12 needs either a link or diverse mountain content.
      const linked=chosen.some(e=>chosen.some(v=>pairs.has(pairKey(e.id,v.id))));
      const variety=new Set(chosen.map(e=>e.kind)).size;
      const hard=chosen.some(e=>['refuge','bivacco','summit','crag','route','lake','ferrata'].includes(e.kind));
      if(limit===15&&!linked || limit===12&&!linked&&!(variety>=3&&hard))continue;
      if(!hard&&!linked){reject('plain_settlement_cluster');continue;}
      best={chosen,roots,vertices,limit,linked};break;
    }
    if(!best){reject('anchor_insufficient_compact_group');continue;}
    const {chosen,roots,vertices}=best;
    const footprint=hull(vertices);
    for(const e of get(anchor.point,15).filter(e=>EXTRA.has(e.kind)&&inHull(e.point,footprint))
      .sort((a,b)=>distance(anchor.point,a.point)-distance(anchor.point,b.point)||cmp(a.id,b.id))){
      if(chosen.length>=8)break;
      if(roots.has(rootKey(e))||chosen.some(s=>s.kind===e.kind))continue;
      chosen.push(e);roots.add(rootKey(e)); // No geometry added: point is already inside the core convex hull.
    }
    const frame=bounds(vertices);
    const groupKeys=chosen.filter(e=>!EXTRA.has(e.kind)).map(rootKey).sort(cmp);
    candidates.push({id:'territory-v2-'+createHash('sha256').update(anchor.id).digest('hex').slice(0,16),
      anchorId:anchor.id,title:anchor.name,region:anchor.region??null,
      regionBasis:anchor.region?'anchor_source':null,
      type:typeFor(chosen),score:score(chosen,frame.diameterKm,pairs),
      bbox:frame.bbox,diameterKm:frame.diameterKm,footprintLimitKm:best.limit,
      extensionReason:best.limit<=8?null:best.linked?'documented_link':'mixed_mountain_scene',
      entities:chosen.map(({id,kind,name,href,point,tier,geometryRef})=>({id,kind,name,href,point,tier,...(geometryRef?{geometryRef}:{})})),
      groupKeys,point:anchor.point});
  }
  const selected=[], signatures=new Set(), nearCells=new Map();
  for(const c of candidates.sort((a,b)=>b.score-a.score||a.diameterKm-b.diameterKm||cmp(a.id,b.id))){
    const sig=c.groupKeys.join('\0');
    if(signatures.has(sig)){reject('duplicate_exact_members');continue;}
    const [x,y]=cell(c.point);
    const nearby=[];for(let i=x-3;i<=x+3;i++)for(let j=y-3;j<=y+3;j++)nearby.push(...(nearCells.get(i+':'+j)||[]));
    if(nearby.some(t=>{const similarity=c.groupKeys.filter(v=>t.groupKeys.includes(v)).length/(new Set([...c.groupKeys,...t.groupKeys]).size);return similarity>=.60&&(distance(c.point,t.point)<3||bboxSimilarity(c.bbox,t.bbox)>=.70);})){reject('duplicate_near_similar_group');continue;}
    signatures.add(sig);selected.push(c);
    const cellKey=x+':'+y;if(!nearCells.has(cellKey))nearCells.set(cellKey,[]);nearCells.get(cellKey).push(c);
  }
  Object.assign(audit,{acceptedInputs:rows.length,candidateAnchors:candidates.length,rejected});
  return selected.map(({groupKeys,point,...t})=>t);
}

const readFile=(path)=>existsSync(path)?readFileSync(path,'utf8'):null;
const clean=(x)=>typeof x==='string'?x.trim():'';
const normalizedRegion = (s) => ({'Friuli-Venezia Giulia':'Friuli Venezia Giulia','Trentino-Alto Adige/Südtirol':'Trentino-Alto Adige',"Valle d'Aosta/Vallée d'Aoste":"Valle d'Aosta"}[clean(s)] ?? clean(s)) || null;
function arbitraryCoordinates(geometry){
  const out=[];let invalid=false;
  const walk=v=>{if(!Array.isArray(v)||!v.length){invalid=true;return;}
    if(typeof v[0]==='number'){if(point(v))out.push(v);else invalid=true;}
    else for(const child of v)walk(child);};
  walk(geometry);return invalid?null:out;
}
function orderedGpx(raw,qa){
  if(!raw||createHash('sha256').update(raw).digest('hex')!==qa.gpxSha256)return null;
  if((raw.match(/<trkseg(?:\s|>)/g)||[]).length!==qa.segmentCount)return null;
  const coordinates=[...raw.matchAll(/<trkpt\s+lat="(-?[\d.]+)"\s+lon="(-?[\d.]+)"/g)].map(m=>[+m[2],+m[1]]);
  return coordinates.length===qa.pointCount&&coordinates.every(point)?coordinates:null;
}
export async function collect(root,dist,read=readFile) {
  const borrow=async p=>import(pathToFileURL(join(root,p)).href);
  const {atlasCanonicalPath}=await borrow('src/lib/placePermalinks.js');
  const {buildClimbingPermalinks}=await borrow('src/lib/climbingPermalinks.mjs');
  const {mergeRefugesForSeo}=await borrow('scripts/merge_refuges_for_seo.mjs');
  const {mergeSheltersForSeo}=await borrow('scripts/merge_shelters_for_seo.mjs');
  const decode=(p)=>{const x=read(p);return x===null?null:JSON.parse(x);};
  const base=(name)=>decode(join(root,'public/data',name));
  const atlas=(name)=>base('atlas/'+name+'-v1.json');
  const established=(href)=>/^\/[a-z0-9/%._-]+\/$/i.test(href)&&
    !href.includes('..')&&existsSync(join(dist,href.slice(1),'index.html'));
  const volume={},dropped={};const skip=(kind,why)=>dropped[kind+':'+why]=(dropped[kind+':'+why]??0)+1;
  const rows=[];
  const keep=(kind,e,{tier,href,p=placePoint(e.geo?.point),region=e.administrativeHierarchy?.region,
    geometry,geometryRef,countsAsRoute=false,groupId}={})=>{
    if(!clean(e.name)||e.name.trim().length<3||/^[\d\s.,-]+$/.test(e.name.trim())||!e.id){skip(kind,'invalid_name_or_id');return;}
    if(!established(href)){skip(kind,'no_local_public_permalink');return;}
    if(!point(p)){skip(kind,'no_verified_position');return;}
    if(e.quality?.reviewRequired||e.held||e.rejected||e.quality?.gate==='G0'){skip(kind,'not_admitted');return;}
    if(geometry&&geometry.length<2){skip(kind,'invalid_geometry');return;}
    const relatedIds=(e.relations||[]).filter(v=>v.verified===true&&v.sourceUrl&&v.target?.id).map(v=>v.target.id);
    const factCount=Object.values(e.facts||{}).filter(v=>v?.value!=null).length;
    rows.push({id:e.id,kind,name:e.name,href,point:p,tier,region:normalizedRegion(region),
      ...(geometry?{geometry}:{}),...(geometryRef?{geometryRef}:{}),countsAsRoute,groupId,relatedIds,
      elevationM:e.facts?.elevationM?.value??e.facts?.quotaCentroM?.value??e.elevationM??null,
      richness:Math.min(4,Number(clean(e.description||e.shortSummary).length>=100)*2+Math.min(2,factCount))});
    volume[kind+':'+tier]=(volume[kind+':'+tier]??0)+1;
  };
  const path=(prefix,e)=>'/'+prefix+'/'+encodeURIComponent(e.slug)+'/';
  for(const [name,kind,prefix,channel] of [
    ['municipalities','town','comuni','ISTAT_DAIT_MUNICIPALITIES'],
    ['settlements','town','borghi','ISTAT21_OSM_SETTLEMENTS'],
    ['summits','summit','cime','GEONAMES_SUMMITS_G2'],
    ['natural-features','pass','passi','NATURAL_FEATURES_PASSES_G2'],
    ['natural-lakes','lake','laghi','NATURAL_FEATURES_LAKES_G2']]){
    const release=atlas(name);
    if(!release?.isPublished||release.releaseChannel!==channel)continue;
    for(const e of release.entities||[]){
      if(e.quality?.gate!=='G2'||!e.quality?.seoIndexable||
        (kind==='pass'&&e.subtype!=='mountain_pass')){skip(kind,'not_admitted');continue;}
      const geometry=e.geo?.area?.coordinates?arbitraryCoordinates(e.geo.area.coordinates):undefined;
      if(geometry===null){skip(kind,'invalid_geometry');continue;}
      keep(kind,e,{tier:'G2',href:path(prefix,e),geometry,groupId:e.isMunicipalCapital===true?e.parentMunicipalityId:undefined});
    }
  }
  const lakesG1=atlas('natural-lake-points-g1');
  for(const e of lakesG1?.entities||[])if(e.quality?.gate==='G1'&&e.quality?.sourcePointVerified&&lakesG1.noindexFollow)
    keep('lake',e,{tier:'G1',href:path('laghi',e)});
  const huts=atlas('refuges'),bivs=atlas('shelters'),old=base('alpine-places.json')?.places||[];
  // Primary CAI FVG places the Costa Baton shelter in Forni di Sotto. The CAI
  // snapshot point instead falls by Catinaccio. Keep it out until reconciled.
  const heldGeographicConflict=new Set(['cai:922202102']);
  const byHut=new Map([...(huts?.entities||[]),...(bivs?.entities||[])].map(e=>[e.id,e]));
  for(const e of mergeSheltersForSeo(mergeRefugesForSeo(old,huts),bivs)){
    if(!['rifugio','bivacco'].includes(e.kind)||!e.id||!e.sourceIds?.cai&&!e.sourceIds?.osm)continue;
    const full=byHut.get(e.id),kind=e.kind==='rifugio'?'refuge':'bivacco';
    if(heldGeographicConflict.has(e.id)){skip(kind,'documented_point_region_conflict');continue;}
    if(full?.quality?.gate==='G0'){skip(kind,'held_G0');continue;}
    keep(kind,{...e,quality:full?.quality,relations:full?.relations},{
      tier:full?.quality?.gate||'public_catalogue',href:atlasCanonicalPath(e),p:placePoint(e),
      region:full?.administrativeHierarchy?.region||e.administrativeHierarchy?.region});
  }
  const climbing=atlas('climbing-curated-public');
  if(climbing?.publicationEnabled&&climbing.qualityGate==='G1'){
    const registry=buildClimbingPermalinks(climbing.records);
    const sites=climbing.records.filter(r=>r.kind==='site');
    dropped['crag:collapsed_subordinate_records']=climbing.records.length-sites.length;
    for(const e of sites){
      const canonical=registry.byRecord.get(e.id);
      if(!canonical?.path){skip('crag','missing_canonical');continue;}
      if(e.sourceOnly||!e.point?.method||!e.point?.role||!e.sourceUrl?.startsWith('https://')||
        /centroid|proxy|bounds|infer|parent|approx/i.test(e.point.method+' '+e.point.role)){skip('crag','held_or_imprecise');continue;}
      keep('crag',e,{tier:'G1',href:'/'+canonical.path.replace(/^\/+|\/+$/g,'')+'/',
        p:placePoint(e.point),groupId:e.id,region:e.region});
    }
  }
  const candidates=base('routes.json')?.routes||[];
  const featured=decode(join(dist,'data/featured-routes.json'))?.routes||[];
  for(const e of new Map([...featured,...candidates].map(e=>[e.slug,e])).values()){
    if(e.activity==='ferrata'){skip('route','alternate_ferrata_representation');continue;}
    if(e.source!=='curated'||e.held||e.rejected){skip('route','not_curated');continue;}
    if(!Array.isArray(e.coordinates)||!e.coordinates.every(point)||e.coordinates.length<2){skip('route','missing_complete_geometry');continue;}
    const geometry=e.coordinates, p=geometry[Math.floor(geometry.length/2)];
    const linked=(e.stops||[]).filter(s=>s.distanceM<=180&&['rifugio','bivacco'].includes(s.kind));
    const known=rows.filter(r=>linked.some(s=>s.slug===r.href.split('/').at(-2)));
    keep('route',{...e,id:'route:'+e.slug,relations:[]},{
      tier:'public_curated',href:path('route',e),p,geometry,geometryRef:{kind:'published_route_coordinates',slug:e.slug},countsAsRoute:true});
    const added=rows.at(-1);
    if(added?.id==='route:'+e.slug)added.relatedIds.push(...known.map(v=>v.id));
  }
  const qa=decode(join(root,'data/snapshots/ferrata-trentino-cc0-gpx-v1/qa.json'))||[];
  const ferrataGpx=new Map(qa.filter(x=>x.geometryRole==='provincial_named_ferrata_alignment'&&x.targetId?.startsWith('cb-ferrata-')).map(v=>[v.targetId,v]));
  for(const [dataset,reviewed] of [['ferrata-dossiers',false],['ferrata-vieferrate-reviewed',true]]){
    const rel=atlas(dataset);if(!rel?.isPublished)continue;
    for(const raw of rel.entities||[]){
      if(reviewed&&(raw.status!=='published'||raw.qualityGate!=='G2')||!reviewed&&raw.quality?.gate!=='G2')continue;
      const e={...raw,id:raw.id||raw.canonicalId};
      const proof=ferrataGpx.get(e.id),asset=proof?.asset;
      const assetRel=asset&&/^[a-z0-9-]+\.gpx$/.test(asset)?'ferrata-gpx/pat-trentino-v1/'+asset:null;
      const geometry=raw.geo?.ferrataGeometry?.coordinates?arbitraryCoordinates(raw.geo.ferrataGeometry.coordinates):
        (assetRel?orderedGpx(read(join(dist,'data',assetRel)),proof):null);
      if(!geometry){skip('ferrata','no_complete_public_technical_alignment');continue;}
      keep('ferrata',e,{tier:'G2',href:path('ferrate',e),p:geometry[0],geometry,region:assetRel?'Trentino-Alto Adige':undefined,
        geometryRef:assetRel?{kind:'technical_alignment_only',localPath:'/data/'+assetRel}:undefined,countsAsRoute:true});
    }
  }
  const gyms=atlas('climbing-gyms');
  for(const e of gyms?.gyms||[]){
    const g=e.position;
    if(!g||!(g.provider==='anncsu'&&g.precision==='address'&&g.source?.startsWith('https://')||
      g.license==='ODbL'&&/^https:\/\/www\.openstreetmap\.org\/(node|way|relation)\/\d+$/.test(g.source||''))){
      skip('gym','no_verified_position');continue;
    }
    keep('gym',e,{tier:'public_catalogue',href:path('palestre',e),p:placePoint(g),region:e.region});
  }
  const cai=atlas('cai-organizations');
  for(const e of cai?.entities||[]){
    if(!cai.isPublished||!e.quality?.publishable||!['G1','G2'].includes(e.quality.gate)){skip('cai','not_admitted');continue;}
    const location=(e.physicalOffices||[]).find(o=>o.geo?.verified===true&&o.geo?.sourceUrl&&o.geo?.point);
    if(!location){skip('cai','no_verified_public_office');continue;}
    keep('cai',e,{tier:e.quality.gate,href:path('sezioni-cai',e),p:placePoint(location.geo.point),
      region:e.facts?.regionalNameReported?.value});
  }
  // Existing aggregate trekking projects need all stage geometries and one route identity.
  const trekking=base('trekking-projects.json');
  const projects=trekking?.projects||trekking?.entities||[];
  if(projects.length)dropped['trekking:project_not_admitted_without_complete_scene_geometry']=projects.length;
  return {rows,volume,dropped};
}
function countBy(rows,k){
  const m={};for(const row of rows){const key=k(row);m[key]=(m[key]||0)+1;}return Object.fromEntries(Object.entries(m).sort(([a],[b])=>cmp(a,b)));
}
export function summarize(territories,source,gates){
  return {schemaVersion:'home-territory-audit-v2',policy:'candidate-not-published',total:territories.length,
    sources:source,composition:gates,
    byRegion:countBy(territories,t=>t.region??'non determinata'),
    byRegionBasis:countBy(territories,t=>t.regionBasis??'non determinata'),
    byType:countBy(territories,t=>t.type),
    byDiameterKm:countBy(territories,t=>t.diameterKm<=8?'<=8':t.diameterKm<=12?'8–12':'12–15'),
    byCount:countBy(territories,t=>t.entities.length),
    containing:countBy(territories.flatMap(t=>[...new Set(t.entities.map(e=>e.kind))]),x=>x),
    byMemberTier:countBy(territories.flatMap(t=>t.entities),e=>e.tier),
    bySceneTier:countBy(territories,t=>t.entities.every(e=>e.tier==='G2')?'all_G2':t.entities.some(e=>e.tier==='G2')?'mixed_with_G2':'no_G2_members'),
    examples:territories.slice(0,12)};
}
export async function run(root,dist,read,emitAll=false){
  if(!existsSync(join(dist,'index.html')))throw Error('Use an existing built dist with canonical HTML dossier pages.');
  const {rows,volume,dropped}=await collect(root,dist,read);
  const gates={},territories=compose(rows,gates);
  return {...summarize(territories,{volume,dropped},gates), ...(emitAll?{territories}:{})};
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const args=process.argv.slice(2);
  if(!args[0]||!args[1]||args.slice(2).some(a=>a!=='--all'))
    throw Error('Usage: node scripts/audit_home_territories_v2.mjs <source checkout> <built dist> [--all]');
  console.log(JSON.stringify(await run(resolve(args[0]),resolve(args[1]),undefined,args.includes('--all')),null,2));
}
