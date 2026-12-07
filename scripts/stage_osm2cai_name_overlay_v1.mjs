/** Preview CAI names without touching the source shards, URLs or deploy workflow. */
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync} from 'node:fs';
import {dirname, isAbsolute, join, relative, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const slugOf = (id) => 'osm-hiking-' + id;

export function approvedOverlay(report) {
  if (report.schema!=='atlas.osm2cai.crosswalk.audit.v1'||report.published!==false||
      !Array.isArray(report.titleSuggestions)) throw Error('Input CAI non riconosciuto');
  const bySlug=new Map(), ids=new Set();
  for(const entry of report.titleSuggestions) {
    if(!Number.isSafeInteger(entry.osmId)||entry.osmId<=0||entry.slug!==slugOf(entry.osmId)||
       entry.sda!==4||!Number.isSafeInteger(entry.caiId)||entry.caiId<=0||
       entry.source!=='https://osm2cai.cai.it/api/v2/hiking-route-osm/'+entry.osmId||
       (entry.previous!==null&&typeof entry.previous!=='string')||
       typeof entry.proposed!=='string'||entry.proposed.trim()!==entry.proposed||
       !entry.proposed||/[<>\x00-\x1f]/.test(entry.proposed)) throw Error('Titolo CAI non valido');
    if(ids.has(entry.slug)) throw Error('ID CAI/OSM duplicato');
    ids.add(entry.slug);
    // Keep an overlong title in review, never truncate a real place or route name.
    if(entry.proposed.length<=100) bySlug.set(entry.slug,entry);
  }
  return bySlug;
}

export function previewRouteName(route,overlay) {
  const match=overlay.get(route.slug);
  if(!match||route.activity!=='hike'||route.name!==match.previous||
    route.sourceUrl!=='https://www.openstreetmap.org/relation/'+match.osmId) return route;
  return {...route,name:match.proposed};
}

export function stageNames(manifestPath, reportPath, outputPath) {
  const manifestBytes=readFileSync(manifestPath);
  const manifest=JSON.parse(manifestBytes);
  const report=JSON.parse(readFileSync(reportPath,'utf8'));
  if(report.stats?.manifest_sha256!==hash(manifestBytes)) throw Error('Il catalogo è cambiato: rifare il confronto');
  const source=realpathSync(dirname(manifestPath));
  const output=resolve(outputPath);
  if(existsSync(output)) throw Error('Usare una cartella di anteprima nuova');
  const inner=relative(source,output);
  if(!inner||!inner.startsWith('..')&&!isAbsolute(inner)) throw Error('La cartella di anteprima deve essere esterna alla fonte');
  const overlay=approvedOverlay(report);
  const seen=new Set(),edits=[];
  const files=(manifest.tiles??[]).flatMap(tile=>tile.files??[]);
  let checked=0;
  for(const file of files) {
    if(!/^routes-tiles\/it_\d+_\d+_\d+\.json$/.test(file)) throw Error('Shard non valido');
    const before=JSON.parse(readFileSync(join(source,file),'utf8'));
    let changes=0;
    const routes=before.routes.map(route=>{
      if(seen.has(route.slug))throw Error('Slug duplicato');
      checked++; seen.add(route.slug);
      const next=previewRouteName(route,overlay);
      if(next!==route)changes++;
      return next;
    });
    if(changes)edits.push({file,changes,data:JSON.stringify({...before,routes})+'\n'});
  }
  if(checked!==manifest.routeCount||seen.size!==Object.keys(manifest.lookup).length)throw Error('Inventario incompleto');
  if(edits.reduce((n,x)=>n+x.changes,0)!==overlay.size)throw Error('Titoli obsoleti o identità mancanti: nessuna scrittura');
  mkdirSync(output,{recursive:false});
  for(const edit of edits) {
    const file=join(output,edit.file);mkdirSync(dirname(file),{recursive:true});writeFileSync(file,edit.data);
  }
  const summary={published:false,checked,patchFiles:edits.length,updatedNames:overlay.size,
    longTitlesKeptInReview:report.titleSuggestions.length-overlay.size,
    edits:edits.map(({file,changes})=>({file,changes}))};
  writeFileSync(join(output,'summary.json'),JSON.stringify(summary,null,2)+'\n');
  return summary;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const args=process.argv.slice(2);
  if(args.length!==3)throw Error('Uso: node stage_osm2cai_name_overlay_v1.mjs MANIFEST AUDIT OUTPUT');
  const {edits,...brief}=stageNames(...args);void edits;console.log(JSON.stringify(brief));
}
