import {mkdirSync,writeFileSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {routeSections,publicRouteRows,validatePublicRoute} from '../supabase/functions/atlas-v2-private-queue-worker/route_catalog.mjs';
export const gpxPath=r=>'atlas/c2c-route-gpx/c2c-'+r.id.split(':').at(-1)+'.gpx';
const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&apos;');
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
export function renderC2cRoutePages({catalog,dist,site,page,crumbs}){
 const rows=publicRouteRows(catalog);
 for(const r of rows){
  const prefix=routeSections[r.kind],section=labels[r.kind],path=prefix+'/'+r.slug+'/',href=site+'/'+path,gpx=gpxPath(r);
  const target=join(dist,'data',gpx);mkdirSync(dirname(target),{recursive:true});writeFileSync(target,routeGpx(r));
  const g=r.geometryFacts,km=(g.distanceM/1000).toLocaleString('it-IT',{maximumFractionDigits:2}),mt=n=>Math.round(n).toLocaleString('it-IT')+' m';
  const fact=(label,value)=>'<li><strong>'+esc(value)+'</strong>'+esc(label)+'</li>';
  const technical=Object.entries(ratings).filter(([k])=>typeof r.reported[k]==='string'&&r.reported[k].trim()).map(([k,label])=>fact(label,r.reported[k]));
  const sourceFacts=Object.entries(reportedNumber).filter(([k])=>typeof r.reported[k]==='number').map(([k,label])=>fact(label,mt(r.reported[k])));
  const description=r.name+' — '+section+'. Tracciato documentato di '+km+' km, con geometria e dati tecnici di fonte.';
  page({path,title:r.name+' | Cima Becco',description,noindex:true,staticOnly:true,canonicalStatic:true,atlas:{kind:r.kind,id:r.id,name:r.name,aliases:[r.id]},
   jsonLd:{'@context':'https://schema.org','@type':'CreativeWork',name:r.name,description,url:href,license:r.source.licenseUrl},
   body:crumbs([[section,site+'/'+prefix+'/'],[r.name]])+'<div class="cima-seo-eyebrow">'+esc(section)+'</div><h1>'+esc(r.name)+'</h1><ul class="facts">'+fact('Lunghezza geometrica',km+' km')+(g.elevationAvailable?fact('Dislivello geometrico positivo',mt(g.gainM))+fact('Dislivello geometrico negativo',mt(g.lossM)):fact('Quote', 'Incomplete'))+technical.join('')+'</ul>'+
   traceSvg(r)+'<p><a class="cta" download href="'+esc(site+'/data/'+gpx)+'">Scarica GPX originale convertito</a></p>'+
   (sourceFacts.length?'<h2>Dati riportati dalla fonte</h2><ul class="facts">'+sourceFacts.join('')+'</ul>':'')+
   '<p>La difficoltà è quella riportata dalla fonte, nella scala originale. Verificare condizioni, accessi, materiale e preparazione prima della partenza.</p><p>'+(r.source.titleAdaptation?'Titolo adattato in italiano. ':'')+'<a href="'+esc(site+'/fonti-e-crediti/')+'">Fonti e crediti del tracciato</a></p>'});
 }
 for(const [kind,prefix] of Object.entries(routeSections)){
  const group=rows.filter(r=>r.kind===kind);if(!group.length)continue;
  const section=labels[kind];page({path:prefix+'/',title:section+' | Cima Becco',description:'Percorsi documentati, dati tecnici e GPX originali convertiti.',noindex:true,staticOnly:true,
   jsonLd:{'@context':'https://schema.org','@type':'CollectionPage',name:section,url:site+'/'+prefix+'/'},
   body:crumbs([[section]])+'<h1>'+esc(section)+'</h1><p>'+group.length+' schede documentate. Consultare le difficoltà originali e verificare le condizioni.</p><ul class="list">'+group.map(r=>'<li><a href="'+esc(site+'/'+prefix+'/'+r.slug+'/')+'">'+esc(r.name)+'</a></li>').join('')+'</ul>'});
 }
 return rows.length;
}
