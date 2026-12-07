/** Build-only CAI visibility: original route shards stay untouched. */
import {createHash} from 'node:crypto';
import {existsSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';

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
  const archive=new Map(),outputFiles=[],seen=new Set(),tiles=[],lookup={};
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
        if(publicTrail(route,confirmed)){lookup[route.slug]=tile.id;return true;}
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
  put(join(root,'routes.json'),isBare?filtered:{...routeList,routes:filtered});
  put(join(root,'routes-manifest.json'),{...m,tiles,lookup,routeCount:Object.keys(lookup).length});
  const pilot=filterAreaPilot(dist,confirmed,names);
  put(join(root,'cai-trail-scope-v1.json'),{source:conf.source,
    publishers:['© Club Alpino Italiano / INFOMONT','© OpenStreetMap contributors'],
    licence:'https://opendatacommons.org/licenses/odbl/1-0/',
    sourceUrls:['https://infomont.cai.it/','https://www.openstreetmap.org/copyright'],
    osmRelationIds:ids});

  return {archive:[...archive.values()],checked,visible:Object.keys(lookup).length,renamed,pilot,source:conf.source};
}
