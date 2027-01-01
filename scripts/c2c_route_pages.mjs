import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {routeSections,publicRouteRows,validatePublicRoute} from '../supabase/functions/atlas-v2-private-queue-worker/route_catalog.mjs';
import {activityRows,renderRouteDirectory} from './public_activity_directory.mjs';
export const gpxPath=r=>'atlas/c2c-route-gpx/c2c-'+r.id.split(':').at(-1)+'.gpx';
const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&apos;');
const reviewedModes=JSON.parse(readFileSync(new URL('./route_catalog_c2c_cutover_v1.json',import.meta.url),'utf8'));
const labels={ski_tour:'Scialpinismo',alpine_route:'Vie alpinistiche',itinerary:'Itinerari escursionistici'};
const ratings={global_rating:'Difficoltà alpinistica',ski_rating:'Difficoltà sciistica',ski_exposition:'Esposizione sciistica',engagement_rating:'Impegno',equipment_rating:'Attrezzatura',rock_free_rating:'Grado libero',rock_required_rating:'Grado obbligatorio',ice_rating:'Difficoltà su ghiaccio',mixed_rating:'Difficoltà su misto',hiking_rating:'Scala escursionistica'};
const reportedNumber={route_length:'Lunghezza riportata',height_diff_up:'Dislivello positivo riportato',height_diff_down:'Dislivello negativo riportato',elevation_min:'Quota minima riportata',elevation_max:'Quota massima riportata'};
export function routeGpx(r){
 validatePublicRoute(r);
 const links=[[r.source.url,'Relazione originale'],[r.source.historyUrl,'Contributori e cronologia'],[r.source.licenseUrl,'CC BY-SA 3.0']].map(([href,text])=>'<link href="'+esc(href)+'"><text>'+esc(text)+'</text></link>').join('');
 const segments=r.segments.map(seg=>'<trkseg>'+seg.map(([lon,lat,z])=>'<trkpt lat="'+lat.toFixed(9)+'" lon="'+lon.toFixed(9)+'">'+(z===null?'':'<ele>'+z.toFixed(3)+'</ele>')+'</trkpt>').join('')+'</trkseg>').join('');
 return '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Cima Becco - conversione geometria Camptocamp" xmlns="http://www.topografix.com/GPX/1/1"><metadata><name>'+esc(r.name)+'</name><desc>Conversione della geometria Camptocamp, segmenti originali conservati; quote assenti non ricostruite.'+(r.source.titleAdaptation?' Titolo adattato in italiano.':'')+'</desc><copyright author="Contributori Camptocamp"><license>'+esc(r.source.licenseUrl)+'</license></copyright>'+links+'</metadata><trk><name>'+esc(r.name)+'</name>'+segments+'</trk></gpx>\n';
}
export function traceSvg(r){
 const pts=r.segments.flat();
 let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
 const lat0=pts[0][1]*Math.PI/180,cos=Math.cos(lat0);
 for(const [x,y] of pts){minX=Math.min(minX,x*cos);maxX=Math.max(maxX,x*cos);minY=Math.min(minY,y);maxY=Math.max(maxY,y);}
 const w=640,h=300,margin=22,scale=Math.min((w-2*margin)/Math.max(1e-8,maxX-minX),(h-2*margin)/Math.max(1e-8,maxY-minY)),dx=(w-(maxX-minX)*scale)/2,dy=(h-(maxY-minY)*scale)/2;
 const xy=([x,y])=>[(dx+(x*cos-minX)*scale).toFixed(2),(dy+(maxY-y)*scale).toFixed(2)].join(',');
 return '<figure><svg role="img" aria-label="Anteprima schematica del tracciato, non cartografia di navigazione" viewBox="0 0 640 300" width="100%" xmlns="http://www.w3.org/2000/svg"><rect width="640" height="300" rx="8" fill="#e7eddf"/>'+r.segments.map(seg=>'<polyline points="'+seg.map(xy).join(' ')+'" fill="none" stroke="#bf2459" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>').join('')+'</svg><figcaption>Anteprima schematica della geometria originale; non sostituisce la cartografia e non attesta la percorribilità.</figcaption></figure>';
}
export function renderC2cRoutePages({catalog,dist,site,page,crumbs,legacy=[],editorialDescription}){
 const rows=publicRouteRows(catalog);
 const details=[];
 for(const r of rows){
  const prefix=routeSections[r.kind],section=labels[r.kind],path=prefix+'/'+r.slug+'/',href=site+'/'+path,gpx=gpxPath(r);
  const target=join(dist,'data',gpx);mkdirSync(dirname(target),{recursive:true});writeFileSync(target,routeGpx(r));
  const g=r.geometryFacts,km=(g.distanceM/1000).toLocaleString('it-IT',{maximumFractionDigits:2}),mt=n=>Math.round(n).toLocaleString('it-IT')+' m';
  const fact=(label,value)=>'<li><strong>'+esc(value)+'</strong>'+esc(label)+'</li>';
  const technical=Object.entries(ratings).filter(([k])=>typeof r.reported[k]==='string'&&r.reported[k].trim()).map(([k,label])=>({label,value:r.reported[k]}));
  const sourceFacts=Object.entries(reportedNumber).filter(([k])=>typeof r.reported[k]==='number'&&Number.isFinite(r.reported[k])&&r.reported[k]>=0).map(([k,label])=>({label,value:mt(r.reported[k])}));
  const reviewed=reviewedModes[r.id.split(':').at(-1)];
  if(reviewed){
   if(reviewed.modes.length===1&&reviewed.modes[0]==='loop')sourceFacts.push({label:'Andamento documentato',value:'Anello'});
   else if(reviewed.modes.length===1&&reviewed.modes[0]==='return_same_way')sourceFacts.push({label:'Rientro indicato',value:'Stessa via; la lunghezza geometrica riguarda la traccia fornita, non necessariamente il totale'});
   else if(reviewed.modes.length>1)sourceFacts.push({label:'Andamento',value:'Varianti riportate dalla fonte; la lunghezza si riferisce alla sola traccia fornita'});
   if(reviewed.days.length)sourceFacts.push({label:'Durata riportata',value:reviewed.days.join('–')+' giorni'});
  }
  // A compact read-model from the same authorized corpus, not the deduplicated
  // index: old direct URLs remain reachable even if excluded from distribution.
  details.push({id:r.id,name:r.name,path:'/'+path,source:'Camptocamp',gpxPath:'data/'+gpx,
   coordinate:r.segments[0][0].slice(0,2),distance:g.distanceM,gain:g.elevationAvailable?g.gainM:null,
   loss:g.elevationAvailable?g.lossM:null,technical,sourceFacts,titleAdaptation:Boolean(r.source.titleAdaptation)});
  const approvedDescription=editorialDescription?.(r.kind,r.id);
  const description=r.name+' — '+section+'. Tracciato documentato di '+km+' km, con geometria e dati tecnici di fonte.';
  page({path,title:r.name+' | Cima Becco',description,noindex:true,canonicalStatic:true,seo:{approvedDescription,kind:'typed_route',name:r.name,label:r.kind==='itinerary'?'Escursione':section,distance:g.distanceM,gain:g.elevationAvailable?g.gainM:null,grade:r.reported.hiking_rating??r.reported.ski_rating??r.reported.global_rating,licence:r.source.license,gpxPath:'/data/'+gpx,point:{lat:r.segments[0][0][1],lng:r.segments[0][0][0]}},atlas:{kind:r.kind,id:r.id,name:r.name,aliases:[r.id]},
   jsonLd:{'@context':'https://schema.org','@type':'CreativeWork',name:r.name,description:approvedDescription||description,url:href,license:r.source.licenseUrl},
   body:crumbs([[section,site+'/'+prefix+'/'],[r.name]])+'<div class="cima-seo-eyebrow">'+esc(section)+'</div><h1>'+esc(r.name)+'</h1><ul class="facts">'+fact('Lunghezza geometrica',km+' km')+(g.elevationAvailable?fact('Dislivello geometrico positivo',mt(g.gainM))+fact('Dislivello geometrico negativo',mt(g.lossM)):fact('Quote', 'Incomplete'))+technical.map(x=>fact(x.label,x.value)).join('')+'</ul>'+
   (approvedDescription?'<section class="cima-seo-body"><h2>Descrizione del percorso</h2>'+approvedDescription.split(/\n\s*\n/).map(x=>'<p>'+esc(x)+'</p>').join('')+'</section>':'')+
   traceSvg(r)+'<p><a class="cta" download href="'+esc(site+'/data/'+gpx)+'">Scarica GPX originale convertito</a></p>'+
   (sourceFacts.length?'<h2>Dati riportati dalla fonte</h2><ul class="facts">'+sourceFacts.map(x=>fact(x.label,x.value)).join('')+'</ul>':'')+
   '<p>La difficoltà è quella riportata dalla fonte, nella scala originale. Verificare condizioni, accessi, materiale e preparazione prima della partenza.</p><p>'+(r.source.titleAdaptation?'Titolo adattato in italiano. ':'')+'<a href="'+esc(site+'/fonti-e-crediti/')+'">Fonti e crediti del tracciato</a></p>'});
 }
 // The projection has no coordinates beyond the first real point, and no
 // private source payloads. Complete segments are loaded from existing GPX.
 const detailDir=join(dist,'data','atlas');mkdirSync(detailDir,{recursive:true});
 writeFileSync(join(detailDir,'activity-dossiers-v1.json'),JSON.stringify({schema:'cimabecco.activity-dossiers.v1',rows:details}));
 for(const kind of Object.keys(routeSections)){
  const {rows:directoryRows,held}=activityRows(kind,rows,legacy,dist);
  renderRouteDirectory({kind,rows:directoryRows,site,page,crumbs,dist});
  console.log('Activity directory',kind,directoryRows.length,'semantic review',held);
 }
 return rows.length;
}
