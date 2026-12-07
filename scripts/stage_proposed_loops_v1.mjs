/** Catalogo editoriale degli anelli: build-only, distinto dai sentieri CAI. */
import {createHash} from 'node:crypto';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';

const read=p=>JSON.parse(readFileSync(p,'utf8'));
const put=(p,v)=>writeFileSync(p,JSON.stringify(v)+'\n');
const digest=b=>createHash('sha256').update(b).digest('hex');
const validName=x=>typeof x==='string'&&x.length>3&&x.length<=105&&!/[<>]/.test(x);
const official=x=>typeof x==='string'&&/^https:\/\/www\.sardegnasentieri\.it\/(?:sentiero|da-vedere)\/[a-z0-9-]+$/.test(x);
const slugOk=x=>typeof x==='string'&&/^anello-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(x);
const origin='Cima Becco · Anelli proposti';
const odbl='https://opendatacommons.org/licenses/odbl/1-0/';
function dist(a,b){
  const k=Math.PI/180,u=(b[0]-a[0])*k,v=(b[1]-a[1])*k;
  const h=Math.sin(v/2)**2+Math.cos(a[1]*k)*Math.cos(b[1]*k)*Math.sin(u/2)**2;
  return 12742017*Math.asin(Math.sqrt(Math.min(1,h)));
}
export function stageProposedLoops({root,release}){
  if(!existsSync(release))return 0;
  const e=read(release);
  if(e.enabled!==true)return 0;
  if(e.version!==1||!Array.isArray(e.entries)||!e.entries.length||e.entries.length>10)
    throw Error('Manifest anelli non valido');
  const mp=join(root,'routes-manifest.json'),m=read(mp);
  const routes=[],seen=new Set(),pending=new Map();
  for(const entry of e.entries){
    if(!slugOk(entry.slug)||seen.has(entry.slug)||Object.hasOwn(m.lookup,entry.slug)||
       entry.file!==entry.slug+'.v1.json')throw Error('Identità anello non valida');
    const bytes=readFileSync(join(dirname(release),entry.file));
    if(entry.sha256!==digest(bytes))throw Error('Checksum anello diverso dalla versione verificata');
    const r=JSON.parse(bytes),xy=r.geometry?.coordinates,ids=r.nodeIds;
    if(r.slug!==entry.slug||r.catalogue!=='anelli-proposti'||r.kind!=='loop'||r.isOfficialCai!==false||
       r.publication!==false||r.seoIndexable!==false||r.routingAllowed!==false||r.passability!=='not-verified'||
       r.licence!==odbl||!validName(r.title)||!validName(r.start?.label)||!official(r.start?.source)||
       !official(r.documentedVariant?.reference)||r.documentedVariant.forestaSGeometryReused!==false||r.documentedVariant.forestaSTextReused!==false||
       r.geometry?.type!=='LineString'||!Array.isArray(xy)||xy.length<20||xy.length>12000||
       !xy.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&p[0]>=6.5&&p[0]<=18.6&&p[1]>=35.4&&p[1]<=47.2)||
       !Array.isArray(ids)||ids.length!==xy.length||!ids.every(id=>typeof id==='string'&&/^[1-9]\d*$/.test(id))||
       ids[0]!==ids.at(-1)||new Set(ids.slice(0,-1)).size!==ids.length-1||ids[0]!==r.start.nodeId||
       xy[0][0]!==xy.at(-1)[0]||xy[0][1]!==xy.at(-1)[1]||
       !Array.isArray(r.legs)||r.legs.length!==2||new Set(r.legs.map(l=>l.relationId)).size!==2||
       !r.legs.every(l=>/^C-[0-9]+[A-Z]?$/.test(l.code)&&/^[1-9]\d*$/.test(l.relationId)&&l.slug==='osm-hiking-'+l.relationId&&l.source==='https://www.openstreetmap.org/relation/'+l.relationId&&
         /^(source-forward|source-reverse)$/.test(l.orientation)&&official(l.orientationSource)&&Object.hasOwn(m.lookup,l.slug)))
      throw Error('Anello non conforme: '+entry.slug);
    const spans=xy.slice(1).map((p,i)=>dist(xy[i],p)),length=Math.round(spans.reduce((a,b)=>a+b,0));
    if(spans.some(s=>s<=0||s>500)||Math.abs(length-r.distanceM)>1||length<1000||length>50000)
      throw Error('Continuità o distanza diversa dalla prova');
    const desc='Anello proposto da Cima Becco, non un singolo sentiero CAI. Partenza: '+r.start.label+'. '+r.documentedVariant.direction+'. Percorribilità attuale non verificata: controlla le condizioni dei guadi con il gestore.';
    const row={slug:r.slug,name:r.title,venueSlugs:[],distanceM:length,gainM:0,lossM:0,elevationAvailable:false,
      loop:true,activity:'hike',source:'curated',surface:'trail',country:'Italy',description:desc,coordinates:xy.map(p=>[...p,0]),
      officialDescriptionUrl:r.documentedVariant.reference,licence:odbl,sourceUpdatedAt:r.reviewedOn,proposalKind:'closed-loop',proposalStart:{label:r.start.label,source:r.start.source},
      proposalLegs:r.legs.map(({slug,code,orientation})=>({slug,code,orientation})),seoIndexable:false};
    const [lon,lat]=xy[Math.floor(xy.length/2)],y=Math.floor(lat),x=Math.floor(lon),key='it_'+y+'_'+x;
    const b=pending.get(key)??{bbox:[y,x,y+1,x+1],routes:[]};
    for(const [a,o] of xy){b.bbox[0]=Math.min(b.bbox[0],o);b.bbox[1]=Math.min(b.bbox[1],a);b.bbox[2]=Math.max(b.bbox[2],o);b.bbox[3]=Math.max(b.bbox[3],a);}
    b.routes.push(row);pending.set(key,b);routes.push(row);seen.add(r.slug);m.lookup[r.slug]=key;
  }
  for(const [id,b] of pending){
    const file='routes-tiles/'+id+'_875.json';
    if(existsSync(join(root,file)))throw Error('Shard anelli già occupato');
    let t=m.tiles.find(x=>x.id===id);
    if(!t){t={id,bbox:b.bbox,files:[],count:0,updatedAt:e.checkedAt};m.tiles.push(t);}
    else t.bbox=t.bbox.map((n,i)=>i<2?Math.min(n,b.bbox[i]):Math.max(n,b.bbox[i]));
    t.files.push(file);t.count+=b.routes.length;
    put(join(root,file),{source:origin,licence:odbl,generatedAt:e.checkedAt,routes:b.routes});
  }
  m.routeCount=Object.keys(m.lookup).length;put(mp,m);
  put(join(root,'proposed-loops-v1.json'),routes.map(({slug,name})=>({slug,name})));
  return routes.length;
}
