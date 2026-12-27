/** Deterministic geographic context for already indexable canonical documents.
 * Never assert administrative membership or a walkable connection from distance.
 * Explicitly distinguish the first GPX point from nearby places.
 */
const kinds=new Set(['comuni','borghi','rifugi','bivacchi','cime','passi','laghi','falesie','ferrate','route_start']);
const valid=p=>p&&kinds.has(p.kind)&&typeof p.path==='string'&&/^\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)+\/$/.test(p.path)&&Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&Math.abs(p.lat)<=85&&Math.abs(p.lng)<=180;
const distance=(a,b)=>{const rad=Math.PI/180;const h=Math.sin((a.lat-b.lat)*rad/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin((a.lng-b.lng)*rad/2)**2;return 12742*Math.asin(Math.min(1,Math.sqrt(h)));};
const key=p=>[Math.floor(p.lat*10),Math.floor(p.lng*10)].join(':');
export function geographicContext(points,allowedPaths,{maxKm=8,maxDegree=8}={}){
 const byPath=new Map(),cells=new Map();
 for(const p of points)if(valid(p)&&allowedPaths.has(p.path)&&!byPath.has(p.path)){
  byPath.set(p.path,p);const k=key(p),list=cells.get(k)||[];list.push(p);cells.set(k,list);
 }
 const candidates=new Map();
 for(const a of byPath.values()){
  const [x,y]=key(a).split(':').map(Number),groups=new Map();
  for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++)for(const b of cells.get((x+i)+':'+(y+j))||[]){
   if(a.path===b.path||a.kind===b.kind||a.kind==='route_start'&&b.kind==='route_start')continue;
   const km=distance(a,b);if(km<0.03||km>maxKm)continue;
   const group=groups.get(b.kind)||[];group.push({a,b,km});groups.set(b.kind,group);
  }
  for(const g of groups.values())for(const row of g.sort((v,w)=>v.km-w.km||v.b.path.localeCompare(w.b.path)).slice(0,2)){
   const id=[row.a.path,row.b.path].sort().join('|');if(!candidates.has(id))candidates.set(id,row);
  }
 }
 const count=new Map(),pairs=[];
 const ordered=[...candidates.values()].sort((a,b)=>a.km-b.km||a.a.path.localeCompare(b.a.path)||a.b.path.localeCompare(b.b.path));
 for(const {a,b,km} of ordered){
  if((count.get(a.path)||0)>=maxDegree||(count.get(b.path)||0)>=maxDegree)continue;
  const route=a.kind==='route_start'?a:b.kind==='route_start'?b:null,place=route===a?b:a;
  pairs.push({from:route?place.path:a.path,to:route?route.path:b.path,kind:route?'nearby_route_start':'nearby_place',km:Math.round(km*10)/10});
  for(const p of [a,b])count.set(p.path,(count.get(p.path)||0)+1);
 }
 return {schema:'cimabecco.seo-geographic-context.v1',maxKm,maxDegree,pairs};
}
