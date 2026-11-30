#!/usr/bin/env node
/**
 * Deriva un indice leggero e intro originali da routes.json e dalle celle già importate.
 * Non inserisce G2, non inventa un attacco/collegamento né cambia il dataset.
 * Default: dry-run. Usare --write per produrre l'indice derivato in public/data/atlas.
 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const infile=resolve(root,'public/data/routes.json');
const tilesDir=resolve(root,'public/data/routes-tiles');
const outfile=resolve(root,'public/data/atlas/ferrata-route-catalog-v1.json');
const catalogue=JSON.parse(readFileSync(infile,'utf8'));
if(!Array.isArray(catalogue.routes))throw Error('Missing routes array; no output written');

const fmt=(n,d=0)=>n.toLocaleString('it-IT',{maximumFractionDigits:d});
function classify(route){
  if(route.activity==='ferrata'||route.viaFerrataScale?.trim())return {kind:'ferrata',evidence:'catalogued'};
  if(/\b(?:via[\s-]+ferrata|ferrata|klettersteig)\b/i.test(route.name||''))return {kind:'ferrata',evidence:'inferred'};
  if(route.caiDifficulty==='EEA'||/\b(?:sentiero|percorso|via)\s+attrezzat[oa]\b/i.test(route.name||''))
    return {kind:'attrezzato',evidence:'inferred'};
  return null;
}
function region(route){
  const pts=route.coordinates||[];
  const p=pts[Math.floor(pts.length/2)]||[];
  const [lng,lat]=p;
  if(!Number.isFinite(lat)||!Number.isFinite(lng))return 'Italia';
  if(lat>46.1&&lat<47.2&&lng>=10.8&&lng<12)return 'Dolomiti occidentali';
  if(lat>46.1&&lat<47.2&&lng>=12&&lng<13.5)return 'Dolomiti orientali';
  if(lat>45&&lat<47.8&&lng>=6&&lng<11)return 'Alpi occidentali e centrali';
  if(lat>45&&lat<47.8&&lng>=11&&lng<17)return 'Alpi orientali';
  if(lat>43.3&&lat<=45.5&&lng>=8&&lng<=15)return 'Appennino settentrionale';
  if(lat>40.5&&lat<=43.5&&lng>=10&&lng<=17)return 'Appennino centrale';
  if(lat>37&&lat<=41&&lng>=13&&lng<=19)return 'Appennino meridionale';
  return 'Italia';
}
function intro(route,cls){
  const name=route.name?.trim()||'Questo itinerario';
  const type=cls.kind==='ferrata'?'via ferrata':'sentiero attrezzato';
  const status=cls.evidence==='catalogued'?'è catalogato come '+type:
    'presenta indizi di classificazione come '+type+', ancora da verificare';
  const area=region(route);
  const parts=[name+' '+status+' '+(area==='Italia'?'nel territorio italiano':'nell’area '+area)+'.'];
  if(Number.isFinite(route.distanceM)&&route.distanceM>0)
    parts.push('La traccia disponibile si estende per '+fmt(route.distanceM/1000,1)+' km, non necessariamente coincidenti con il solo tratto attrezzato.');
  if(route.elevationAvailable!==false&&Number.isFinite(route.gainM)&&route.gainM>0)
    parts.push('Il dislivello positivo registrato è '+fmt(route.gainM)+' m.');
  if(route.viaFerrataScale?.trim())parts.push('La scala ferrata riportata è '+route.viaFerrataScale.trim()+', senza conversioni.');
  else if(route.caiDifficulty)parts.push('Classificazione CAI presente: '+route.caiDifficulty+' (non prova da sola la presenza di cavi).');
  if(route.trailRef?.trim())parts.push('Segnavia riportato: '+route.trailRef.trim()+'.');
  const stops=(route.stops||[]).filter(s=>s&&s.distanceM>=0&&s.distanceM<=180&&(s.kind==='rifugio'||s.kind==='bivacco')).slice(0,3);
  if(stops.length)parts.push('Nei pressi della traccia risultano '+stops.map(s=>s.name).join(', ')+': la vicinanza non garantisce accessibilità.');
  parts.push('Il dato cartografico non descrive lo stato attuale di cavi, ancoraggi, accessi o condizioni di sicurezza.');
  return parts.join(' ');
}
// Scansiona anche le celle esistenti: NON riscarica dati e NON allarga il catalogo.
// Un solo record per slug anche quando una relation ricade in più tile.
const unique=new Map();
const files=[infile,...readdirSync(tilesDir).filter(name=>name.endsWith('.json')).sort().map(name=>resolve(tilesDir,name))];
for(const file of files){
  const document=file===infile?catalogue:JSON.parse(readFileSync(file,'utf8'));
  if(!Array.isArray(document.routes))throw Error('Missing routes in '+file);
  for(const route of document.routes){
    if(route.source!=='curated'||!route.slug||!route.coordinates?.length)continue;
    const cls=classify(route);
    if(!cls)continue;
    const earlier=unique.get(route.slug);
    if(!earlier||earlier.route.coordinates.length<route.coordinates.length)unique.set(route.slug,{route,cls});
  }
}
const entries=[];
for(const {route,cls} of unique.values()){
  const pos=route.coordinates[Math.floor(route.coordinates.length/2)];
  if(!pos||![pos[0],pos[1]].every(Number.isFinite))continue;
  const narrative=intro(route,cls);
  const original=route.description?.trim()||'';
  const keepOriginal=original&&!/^(?:tracciato osm da verificare|gpx route)/i.test(original);
  entries.push({
    routeSlug:route.slug,name:route.name||route.slug,sourceType:'curated_route',
    status:'derived_unreviewed',kind:cls.kind,classificationEvidence:cls.evidence,
    seoIndexable:false,position:{lat:pos[1],lng:pos[0],role:'point_on_source_route_not_ferrata_entry'},
    narrative:keepOriginal?original:narrative,
    factsUsed:{
      distanceM:Number.isFinite(route.distanceM)?route.distanceM:null,
      gainM:route.elevationAvailable!==false&&Number.isFinite(route.gainM)?route.gainM:null,
      viaFerrataScale:route.viaFerrataScale||null,caiDifficulty:route.caiDifficulty||null,
      trailRef:route.trailRef||null,
    },
  });
}
entries.sort((a,b)=>a.routeSlug.localeCompare(b.routeSlug,'it'));
const output={schemaVersion:'1.0',releaseChannel:'FERRATA_ROUTE_CATALOG_DERIVED_V1',isPublished:true,publicBrowseOnly:true,
  note:'Indice da route.json e celle locali OSM già importate. Non crea nuove identità G2, safety facts o accessi.',count:entries.length,entities:entries};
if(process.argv.includes('--write')){
  mkdirSync(dirname(outfile),{recursive:true});
  writeFileSync(outfile,JSON.stringify(output,null,2)+'\n');
  console.log('Scritto manifest delle intro: '+outfile);
}else console.log('Dry-run: '+entries.length+' percorsi con intro da '+files.length+' file locali. Esegui con --write per salvare, senza promuovere SEO.');
