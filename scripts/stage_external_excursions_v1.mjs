/** Build-only import of independently sourced complete hikes, separate from CAI trail lots. */
import {createHash} from 'node:crypto';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {gunzipSync} from 'node:zlib';
const read=p=>JSON.parse(readFileSync(p,'utf8'));
const put=(p,v)=>writeFileSync(p,JSON.stringify(v)+'\n');
const digest=b=>createHash('sha256').update(b).digest('hex');
const validName=x=>typeof x==='string'&&x.trim().length>2&&x.length<=105&&!/[<>]/.test(x);
export function stageExternalExcursions({root,release}){
  if(!existsSync(release))return 0;
  const cfg=read(release);
  if(cfg.enabled!==true)return 0;
  if(!Array.isArray(cfg.parts)||!cfg.parts.length||cfg.parts.length>24||!Number.isInteger(cfg.count)||cfg.count<1||cfg.count>600)
    throw Error('Manifest MEMO non valido');
  const mp=join(root,'routes-manifest.json'),m=read(mp);
  const routes=[],seen=new Set(),files=new Set(),geom=new Set();
  for(const p of cfg.parts){
    if(!/^external-excursions-v1-part-[0-9]{2}\.json\.gz$/.test(p.file)||files.has(p.file))throw Error('Parte MEMO non valida');
    files.add(p.file);
    const bytes=readFileSync(join(dirname(release),p.file));
    if(digest(bytes)!==p.sha256)throw Error('Checksum MEMO non corrispondente');
    const pack=JSON.parse(gunzipSync(bytes,{maxOutputLength:9_000_000}));
    if(!Array.isArray(pack)||pack.length!==p.count||!pack.length)throw Error('Numero di escursioni MEMO non valido');
    for(const x of pack){
      const id=/^memo-anpi-([1-9]\d*)$/.exec(x?.slug??'')?.[1];
      const rpe=/^rpe-piemonte-[a-z0-9]{2,13}$/.test(x?.slug??'');
      const sourceValid=id
        ? x.licence==='MEMO – ANPI · CC BY 4.0'&&x.sourceUrl?.startsWith('https://memo.anpi.it/percorsi/'+id+'/')
        : rpe&&x.licence==='Regione Piemonte · CC BY 4.0'&&x.sourceUrl==='https://www.geoportale.piemonte.it/geonetwork/geonetwork/api/records/r_piemon:5202db04-0c5f-4417-b9af-de3949066860'&&x.loop===true;
      if(!sourceValid||seen.has(x.slug)||Object.hasOwn(m.lookup,x.slug)||x.source!=='curated'||x.activity!=='hike'||
        !validName(x.name)||
        (id?!['T','E','EE'].includes(x.caiDifficulty):x.caiDifficulty!==undefined)||!Number.isInteger(x.distanceM)||x.distanceM<1500||x.distanceM>38000||
        !Array.isArray(x.coordinates)||x.coordinates.length<25||x.coordinates.length>20000||
        x.coordinates.some(p=>!Array.isArray(p)||p.length!==3||!p.every(Number.isFinite)||p[0]<6.5||p[0]>18.6||p[1]<35.4||p[1]>47.2))
        throw Error('Escursione MEMO non valida: '+x?.slug);
      const fingerprint=digest(JSON.stringify(x.coordinates));
      if(geom.has(fingerprint))throw Error('Geometria MEMO duplicata');
      geom.add(fingerprint);seen.add(x.slug);routes.push(x);
    }
  }
  if(routes.length!==cfg.count)throw Error('Conteggio MEMO non corrispondente');
  const buckets=new Map(),outputs=[];
  for(const r of routes){
    const [lon,lat]=r.coordinates[Math.floor(r.coordinates.length/2)];
    const y=Math.floor(lat),x=Math.floor(lon),key='it_'+y+'_'+x;
    const b=buckets.get(key)??{bbox:[y,x,y+1,x+1],routes:[]};
    for(const [a,o] of r.coordinates){
      b.bbox[0]=Math.min(b.bbox[0],o);b.bbox[1]=Math.min(b.bbox[1],a);
      b.bbox[2]=Math.max(b.bbox[2],o);b.bbox[3]=Math.max(b.bbox[3],a);
    }
    b.routes.push(r);buckets.set(key,b);m.lookup[r.slug]=key;
  }
  for(const [id,b] of buckets){
    let target=m.tiles.find(t=>t.id===id);
    if(!target){target={id,bbox:b.bbox,files:[],count:0,updatedAt:cfg.checkedAt};m.tiles.push(target);}
    else target.bbox=target.bbox.map((n,i)=>i<2?Math.min(n,b.bbox[i]):Math.max(n,b.bbox[i]));
    for(let i=0;i<b.routes.length;i+=75){
      const file='routes-tiles/'+id+'_'+(850+Math.floor(i/75))+'.json';
      if(target.files.includes(file)||(existsSync(join(root,file))&&read(join(root,file)).source!=='MEMO – ANPI e Regione Piemonte'))throw Error('Shard escursioni già riservato');
      const chunk=b.routes.slice(i,i+75);
      outputs.push([file,{source:'MEMO – ANPI e Regione Piemonte',licence:'CC BY 4.0',generatedAt:cfg.checkedAt,routes:chunk}]);
      target.files.push(file);target.count+=chunk.length;
    }
  }
  m.routeCount=Object.keys(m.lookup).length;
  for(const [file,data] of outputs)put(join(root,file),data);
  put(mp,m);
  put(join(root,'external-excursions-v1.json'),routes.map(({slug,name})=>({slug,name})));
  return routes.length;
}
