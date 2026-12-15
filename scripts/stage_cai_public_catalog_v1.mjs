/** Build-only CAI visibility: original route shards stay untouched. */
import {createHash} from 'node:crypto';
import {existsSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {gunzipSync} from 'node:zlib';

const legacyHiking=/^osm-hiking-([1-9]\d*)$/;
const read=(path)=>JSON.parse(readFileSync(path,'utf8'));
const put=(path,data)=>writeFileSync(path,JSON.stringify(data)+'\n');
const digest=(bytes)=>createHash('sha256').update(bytes).digest('hex');

export function publicTrail(route,confirmed) {
  const match=legacyHiking.exec(route.slug);
  if(!match) return true; // Other content lives under its existing editorial/dataset rules.
  return confirmed.has(Number(match[1])) &&
    route.sourceUrl==='https://www.openstreetmap.org/relation/'+match[1];
}

export function publicPilotRow(row,confirmed) {
  const match=legacyHiking.exec(row?.[1]);
  return !match || confirmed.has(Number(match[1]));
}

export function withCaiDisplayName(route,names) {
  const match=legacyHiking.exec(route.slug);
  const title=match?names[match[1]]:null;
  if(!title||route.name!==title[0]||route.activity!=='hike'||
     route.sourceUrl!=='https://www.openstreetmap.org/relation/'+match[1])return route;
  return {...route,name:title[1]};
}
function readCaiTitles(release) {
  const file=join(dirname(release),'name-release-v1.json');
  if(!existsSync(file)||read(file).enabled!==true)return {};
  const bytes=readFileSync(join(dirname(release),'route-display-names-v1.json'));
  if(digest(bytes)!==read(file).idsSha256)throw Error('Archivio titoli CAI modificato');
  const titles=JSON.parse(bytes);
  if(!titles||typeof titles!=='object'||Array.isArray(titles)||
     Object.entries(titles).some(([id,pair])=>!/^[1-9]\d*$/.test(id)||!Array.isArray(pair)||pair.length!==2||
       (pair[0]!==null&&typeof pair[0]!=='string')||typeof pair[1]!=='string'||
       !pair[1].trim()||pair[1].length>100||/[<>]/.test(pair[1])))throw Error('Titoli CAI in formato non valido');
  return titles;
}

// Separate build overlay: incoming CAI routes are never written back into the legacy shards.
export function validCaiBatchCount(count) {return Number.isSafeInteger(count)&&count>=400&&count<=1200;}

// A rolling OSM refresh may already contain an official CAI batch identity.
// Keep its existing geometry and permalink; enrich only a generic name using
// the positively verified CAI record for that same OSM relation.
export function reconcileCaiOverlap(existing,incoming,confirmed) {
  if(existing.slug!==incoming.slug||!publicTrail(existing,confirmed)||!publicTrail(incoming,confirmed)||
    incoming.officialDescriptionUrl!=='https://osm2cai.cai.it/api/v2/hiking-route-osm/'+legacyHiking.exec(incoming.slug)?.[1])return existing;
  if(!/^(?:sentiero(?:\s+(?:cai|sat))?\s+[\w\-/]+|route\s*\d+|\d+[a-z]?)$/i.test(existing.name?.trim()??''))return existing;
  if(typeof incoming.name!=='string'||!incoming.name.trim()||incoming.name.length>100||/[<>]/.test(incoming.name))return existing;
  return {...existing,name:incoming.name,officialDescriptionUrl:incoming.officialDescriptionUrl};
}
function addCaiRoutes({release,root,confirmed,seen,tiles,lookup,generatedAt,publishedFiles,overlapUpdates}) {
  const file=join(dirname(release),'new-routes-v1.json');
  if(!existsSync(file))return 0;
  const first=read(file);
  if(!Array.isArray(first))throw Error('Primo lotto CAI non valido');
  const second=readFileSync(join(dirname(release),'new-routes-v2.json.gz'));
  if(digest(second)!=='16b8f616ce973f8eaf80927bcac564a23e56635f4213df56ac1d92d88574411a')throw Error('Secondo lotto CAI non verificato');
  const followup=JSON.parse(gunzipSync(second,{maxOutputLength:2_000_000}));
  if(!Array.isArray(followup)||followup.length!==111)throw Error('Secondo lotto CAI non valido');
  const nextPath=join(dirname(release),'bulk-release-v1.json');
  const next=existsSync(nextPath)?read(nextPath):null;
  const bulk=[];
  if(next?.enabled===true){
    const files=next.batches;
    if(!Array.isArray(files)||files.length===0||files.length>30)throw Error('Manifest dei lotti CAI non valido');
    const used=new Set(), ids=new Set();
    for(const entry of files){
      if(!/^[0-9]{3}$/.test(entry.id)||ids.has(entry.id)||!validCaiBatchCount(entry.count)||
        !Array.isArray(entry.parts)||entry.parts.length===0||entry.parts.length>40)
        throw Error('Lotto CAI non valido: almeno 400 tracce verificate');
      ids.add(entry.id);
      let count=0;
      for(const part of entry.parts){
        if(!/^new-routes-bulk-[0-9]{3}-part-[0-9]{2}\.json\.gz$/.test(part.file)||
          !part.file.startsWith('new-routes-bulk-'+entry.id+'-part-')||used.has(part.file)||
          !Number.isSafeInteger(part.count)||part.count<1||part.count>100)
          throw Error('Parte del lotto CAI non valida');
        const data=readFileSync(join(dirname(release),part.file));
        if(digest(data)!==part.sha256)throw Error('Archivio del lotto CAI modificato');
        const payload=JSON.parse(gunzipSync(data,{maxOutputLength:12_000_000}));
        if(!Array.isArray(payload)||payload.length!==part.count)throw Error('Cardinalità parte CAI non corrispondente');
        used.add(part.file);bulk.push(...payload);count+=payload.length;
      }
      if(count!==entry.count)throw Error('Cardinalità lotto CAI non corrispondente');
    }
  }
  const incoming=[...first,...followup,...bulk];
  if(incoming.length>20000)throw Error('Nuovi lotti CAI oltre il limite');
  const batches=new Map(), imported=new Set(), overlapping=new Map();
  for(const route of incoming) {
    const id=legacyHiking.exec(route.slug)?.[1];
    if(!id||!publicTrail(route,confirmed)||imported.has(id)||route.activity!=='hike'||
       route.officialDescriptionUrl!=='https://osm2cai.cai.it/api/v2/hiking-route-osm/'+id||
       typeof route.name!=='string'||route.name.length>100||!route.name.trim()||/[<>]/.test(route.name)||
       !['T','E','EE'].includes(route.caiDifficulty)||route.distanceM<1000||
       !Array.isArray(route.coordinates)||route.coordinates.length<10||
       route.coordinates.some(p=>!Array.isArray(p)||p.length!==3||!p.every(Number.isFinite)||
         p[0]<6.5||p[0]>18.6||p[1]<35.4||p[1]>47.2))throw Error('Nuovo sentiero CAI non valido: '+route.slug);
    imported.add(id);
    // If the rolling legacy source later discovers this identity, keep the already-visible route.
    if(seen.has(route.slug)||seen.has('osm-ferrata-'+id)){
      // Only public paths may enter the directory, never hidden or ferrata identities.
      const file=publishedFiles.get(route.slug);
      if(file&&lookup[route.slug]){
        const rows=overlapping.get(file)??new Map();
        rows.set(route.slug,route);overlapping.set(file,rows);
      }
      continue;
    }
    const [lon,lat]=route.coordinates[Math.floor(route.coordinates.length/2)];
    const y=Math.floor(lat), x=Math.floor(lon), key='it_'+y+'_'+x;
    const bucket=batches.get(key)??{bbox:[y,x,y+1,x+1],routes:[]};
    for(const [lng,la] of route.coordinates) {
      bucket.bbox[0]=Math.min(la,bucket.bbox[0]);bucket.bbox[1]=Math.min(lng,bucket.bbox[1]);
      bucket.bbox[2]=Math.max(la,bucket.bbox[2]);bucket.bbox[3]=Math.max(lng,bucket.bbox[3]);
    }
    bucket.routes.push(route);lookup[route.slug]=key;batches.set(key,bucket);
  }
  const updates=[];
  for(const [file,incomingRows] of overlapping){
    const path=join(root,file),tile=read(path);
    let changed=false;
    const routes=tile.routes.map(existing=>{
      const incoming=incomingRows.get(existing.slug);
      if(!incoming)return existing;
      const next=reconcileCaiOverlap(existing,incoming,confirmed);
      if(next!==existing){changed=true;overlapUpdates.set(existing.slug,incoming);}
      // An already visible CAI batch path remains discoverable without a second track.
      updates.push({slug:next.slug,name:next.name});
      return next;
    });
    if(changed)put(path,{...tile,routes});
  }
  let added=0;
  for(const [key,bucket] of batches) {
    const existing=tiles.find(item=>item.id===key);
    const files=[];
    for (let from=0;from<bucket.routes.length;from+=100){
      const offset=900+Math.floor(from/100);
      if(offset>999)throw Error('Numero di shard CAI oltre il limite');
      const file='routes-tiles/'+key+'_'+offset+'.json';
      if(existing?.files.includes(file))throw Error('Indice sentieri CAI riservato già in uso');
      put(join(root,file),{generatedAt,source:'CAI/INFOMONT · OpenStreetMap',
        licence:'ODbL 1.0',routes:bucket.routes.slice(from,from+100)});
      files.push(file);
    }
    if(existing){
      existing.bbox=existing.bbox.map((n,i)=>i<2?Math.min(n,bucket.bbox[i]):Math.max(n,bucket.bbox[i]));
      existing.files.push(...files);existing.count+=bucket.routes.length;
    }else tiles.push({id:key,bbox:bucket.bbox,files,count:bucket.routes.length,updatedAt:generatedAt});
    updates.push(...bucket.routes.map(({slug,name})=>({slug,name})));added+=bucket.routes.length;
  }
  put(join(root,'cai-new-trails-v1.json'),updates);
  return added;
}

function filterAreaPilot(dist,confirmed,names) {
  const root=join(dist,'data','trail-search-pilot-v1');
  const path=join(root,'manifest.json');
  if(!existsSync(path))return {hiddenRows:0,changedCells:0};
  const m=read(path);
  const updated={...m,cells:{...m.cells}};
  let hiddenRows=0,changedCells=0;
  for(const [key,file] of Object.entries(m.cells??{})) {
    if(file===null)continue;
    if(!/^cell-\d+_\d+-[a-f0-9]{12}\.json$/.test(file))throw Error('Cella topografica non valida');
    const before=read(join(root,file));
    let renamed=false;
    const rows=before.filter(row=>publicPilotRow(row,confirmed)).map(row=>{
      const match=legacyHiking.exec(row?.[1]);
      const title=match?names[match[1]]:null;
      if(!title||row[2]!==title[0])return row;
      const next=[...row];next[2]=title[1];renamed=true;return next;
    });
    if(!renamed&&rows.length===before.length)continue;
    hiddenRows+=before.length-rows.length;
    changedCells++;
    rmSync(join(root,file));
    if(!rows.length)updated.cells[key]=null;
    else {
      const bytes=JSON.stringify(rows)+'\n';
      const next='cell-'+key.replace(':','_')+'-'+digest(bytes).slice(0,12)+'.json';
      updated.cells[key]=next;writeFileSync(join(root,next),bytes);
    }
  }
  if(changedCells)put(path,updated); // Keep the existing documented trail starts and coverage cells.
  return {hiddenRows,changedCells};
}

export function stageCaiPublicCatalog({source,dist,release,idsPath}) {
  if(!existsSync(release)||read(release).enabled!==true)return null;
  if(resolve(source)===resolve(join(dist,'data')))throw Error('La sorgente e il sito stagionato devono essere distinti');
  const conf=read(release);
  const dataBytes=readFileSync(idsPath);
  const ids=JSON.parse(dataBytes);
  if (conf.idsSha256!==digest(dataBytes)||!Array.isArray(ids)||ids.length<15000||
      ids.some((id,i)=>!Number.isSafeInteger(id)||id<=0||i>0&&id<=ids[i-1])) {
    throw Error('Archivio CAI mancante, incompleto o modificato; non pubblicare');
  }
  const confirmed=new Set(ids), names=readCaiTitles(release);
  const root=join(dist,'data');
  const m=read(join(source,'routes-manifest.json'));
  const archive=new Map(),outputFiles=[],seen=new Set(),tiles=[],lookup={},publishedFiles=new Map(),overlapUpdates=new Map();
  let checked=0,renamed=0;
  for(const tile of m.tiles) {
    let count=0;
    const files=[];
    for(const file of tile.files) {
      if(!/^routes-tiles\/it_\d+_\d+_\d+\.json$/.test(file))throw Error('Shard non valido');
      const old=read(join(source,file));
      let localNames=0;
      const rows=old.routes.filter(route=>{
        if(seen.has(route.slug)||m.lookup[route.slug]!==tile.id)throw Error('Lookup incoerente');
        seen.add(route.slug);checked++;
        if(publicTrail(route,confirmed)){lookup[route.slug]=tile.id;publishedFiles.set(route.slug,file);return true;}
        archive.set(route.slug,{slug:route.slug,name:route.name});
        return false;
      }).map(route=>{const next=withCaiDisplayName(route,names);if(next!==route)localNames++;return next;});
      renamed+=localNames;
      if(rows.length){files.push(file);count+=rows.length;}
      if(localNames||rows.length!==old.routes.length)outputFiles.push({file,data:rows.length?{...old,routes:rows}:null});
    }
    if(files.length)tiles.push({...tile,files,count});
  }
  if(checked!==m.routeCount||seen.size!==Object.keys(m.lookup).length||archive.size===0||
     Object.keys(lookup).length<5000)throw Error('Contatori Atlante incoerenti; non pubblicare');
  const routeList=read(join(source,'routes.json'));
  const isBare=Array.isArray(routeList);
  const previous=isBare?routeList:routeList.routes;
  const filtered=previous.filter(route=>{
    if(publicTrail(route,confirmed))return true;
    archive.set(route.slug,{slug:route.slug,name:route.name});
    return false;
  }).map(route=>withCaiDisplayName(route,names));
  for(const edit of outputFiles) {
    if(edit.data)put(join(root,edit.file),edit.data);
    else rmSync(join(root,edit.file),{force:true});
  }
  const added=addCaiRoutes({release,root,confirmed,seen,tiles,lookup,generatedAt:m.generatedAt,publishedFiles,overlapUpdates});
  const finalRoutes=filtered.map(route=>overlapUpdates.has(route.slug)?reconcileCaiOverlap(route,overlapUpdates.get(route.slug),confirmed):route);
  put(join(root,'routes.json'),isBare?finalRoutes:{...routeList,routes:finalRoutes});
  put(join(root,'routes-manifest.json'),{...m,tiles,lookup,routeCount:Object.keys(lookup).length});
  const pilot=filterAreaPilot(dist,confirmed,names);
  put(join(root,'cai-trail-scope-v1.json'),{source:conf.source,
    publishers:['© Club Alpino Italiano / INFOMONT','© OpenStreetMap contributors'],
    licence:'https://opendatacommons.org/licenses/odbl/1-0/',
    sourceUrls:['https://infomont.cai.it/','https://www.openstreetmap.org/copyright'],
    osmRelationIds:ids});

  return {archive:[...archive.values()],checked,visible:Object.keys(lookup).length,renamed,added,pilot,source:conf.source};
}
