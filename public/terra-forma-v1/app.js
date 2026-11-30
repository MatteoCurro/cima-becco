(() => {
'use strict';
const TOKEN=String(window.CB_TERRA_MAPBOX_TOKEN||'').trim();
const REMOTE='https://raw.githubusercontent.com/MatteoCurro/cima-becco/main/public/data/';
const SITE='https://www.cimabecco.it/';
const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s));
const esc=s=>String(s??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
const fmt=n=>Number(n).toLocaleString('it-IT');
const mm=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const categories=[['rifugio','Rifugi'],['bivacco','Bivacchi'],['cima','Cime'],['ferrata','Ferrate'],['falesia','Falesie'],['paese','Paesi'],['sentiero','Sentieri']];
const glyph={rifugio:'⌂',bivacco:'▱',cima:'△',ferrata:'╱',falesia:'⋮',sentiero:'⌁',paese:'◇'};
let areas=[
 {name:'Tre Cime',description:'Dolomiti di Sesto',center:[12.311,46.625],zoom:12.3,bearing:-26,pitch:71},
 {name:'Cortina',description:'Le Tofane e il Cristallo',center:[12.115,46.532],zoom:11.3,bearing:19,pitch:69},
 {name:'Sella',description:'Rocce, rifugi, vie ferrate',center:[11.816,46.523],zoom:12.1,bearing:-34,pitch:71},
 {name:'Fanes',description:'Altopiani e paesaggi aperti',center:[12.011,46.615],zoom:11.8,bearing:24,pitch:70}
];
const initial={home:1.17,index:1,detail:1.06};
let P=[];let routeItems=[];let saveSet=new Set();try{saveSet=new Set(JSON.parse(localStorage.getItem('cb-tf5-saved')||'[]'));}catch{}
const state={view:'home',cat:'rifugio',area:'Tre Cime',selected:'locatelli',tab:'overview',mode3d:true,base:'satellite',loaded:false,rendered:false,map:null,mapStyle:null,mapIntroDone:false,preview:null,fullLoaded:false,cragsLoaded:false,weather:null,wxCache:new Map(),wxLastKey:'',wxAbort:null,wxTimer:null,wxTick:null,wxPhase:'none',wxLocation:null,activeRoute:null,routeAnimation:null,filterElevation:false,filterCapacity:false,sort:'smart',query:'',mapTouch:false,isChangingStyle:false,token:TOKEN,hoveredId:null,homeFocusIds:new Set(),homeFocus:null,homeFeedLoaded:false,homeFeedVerified:false,homeFocusRoute:null,focusMarkers:[],focusPopup:null,weatherEffectsKey:null,weatherTransitionTimer:null,homeRouteCoordinates:null,lastCameraFocus:0,previousView:'index',detailFromHome:false};
function toast(msg){const el=$('#toast');el.textContent=msg;el.hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.hidden=true,3200)}
function showLoading(msg,visible=true){$('#loadingNotice').textContent=msg;$('#loadingNotice').hidden=!visible}
function setStatus(msg){$('#uiStatus').textContent=msg}
function current(){return P.find(x=>x.id===state.selected)||P[0]}
function areaFor(p){if(!p)return areas[0];return areas.find(x=>x.name===p.area)||areas.find(x=>x.name===state.area)||areas[0]}
function prettyKind(k){return ({rifugio:'Rifugio',bivacco:'Bivacco',cima:'Cima',ferrata:'Via ferrata',falesia:'Falesia',sentiero:'Sentiero',paese:'Paese'})[k]||k}
function numberInfo(p){if(p.kind==='ferrata')return p.extra?'Grado '+p.extra:'Punto d’itinerario';if(p.kind==='falesia')return 'Sito geolocalizzato';if(p.kind==='sentiero')return p.km?`${p.km.toFixed(1)} km`:'Traccia documentata';return Number.isFinite(p.alt)?fmt(p.alt)+' m':'Quota non rilevata'}
function subtitle(p){return prettyKind(p.kind)+' · '+p.area+' · '+numberInfo(p)}
function ordered(xs){const q=state.query.trim().toLocaleLowerCase('it-IT');return xs.filter(x=>(!q||(x.name+' '+x.area).toLocaleLowerCase('it-IT').includes(q)))
 .filter(x=>!state.filterElevation||(x.alt!=null||x.kind==='sentiero'&&x.gain!=null))
 .filter(x=>!state.filterCapacity||(x.extra!=null&&['rifugio','bivacco'].includes(x.kind)))
 .sort((a,b)=>state.sort==='name'?a.name.localeCompare(b.name,'it'):state.sort==='height'?(b.alt??-100)-(a.alt??-100):
 Number(b.area===state.area)-Number(a.area===state.area)|| Number(b.origin==='summits-g2')-Number(a.origin==='summits-g2')||a.name.localeCompare(b.name,'it'));}
function relevant(){
 if(state.view==='home')return P.filter(x=>state.homeFocusIds.has(x.id)&&Number.isFinite(x.lat)&&Number.isFinite(x.lng));
 if(state.view==='detail'){const p=current();return P.filter(x=>x.id===p?.id||(x.area===p?.area&&['rifugio','bivacco','cima','ferrata','falesia'].includes(x.kind))).slice(0,120)}
 return ordered(P.filter(x=>x.kind===state.cat)).slice(0,state.fullLoaded?1800:800);
}
function geoFeature(p){return {type:'Feature',id:p.id,properties:{id:p.id,name:p.name,kind:p.kind,alt:p.alt??'',area:p.area},geometry:{type:'Point',coordinates:[p.lng,p.lat]}}}
function geoCollection(xs){return {type:'FeatureCollection',features:xs.filter(x=>Number.isFinite(x.lat)&&Number.isFinite(x.lng)).map(geoFeature)}}
function applyFiltersMap(){
 const m=state.map;if(!m?.isStyleLoaded())return;
 const src=m.getSource('cb-pois');if(src)src.setData(geoCollection(relevant()));
 for(const layer of ['cb-selected-halo','cb-selected'])if(m.getLayer(layer))m.setFilter(layer,['==',['get','id'],state.selected]);
 for(const layer of ['cb-marker-halo','cb-marker','cb-marker-core','cb-marker-label','cb-selected-halo','cb-selected','cb-hover']){
  if(m.getLayer(layer))m.setLayoutProperty(layer,'visibility',state.view==='home'?'none':'visible');
 }
 // Clusters are not needed for a small editorial focus.
 for(const layer of ['cb-cluster','cb-cluster-ring','cb-cluster-label']){if(m.getLayer(layer))m.setLayoutProperty(layer,'visibility',state.view==='home'?'none':'visible')}
}
function renderAreaCards(){/* Il focus usa la rotazione editoriale esistente; nessun selettore alternativo di aree nella home. */}
function renderFeatured(){
 const items=[];
 if(state.homeFocus?.route){const r=state.homeFocus.route;items.push({id:'',name:r.name,kind:'sentiero',meta:[Number.isFinite(r.distanceKm)?r.distanceKm.toFixed(1)+' km':null,r.gainM!=null?'+'+r.gainM+' m':null].filter(Boolean).join(' · '),href:makeSiteHref(r.href)})}
 const ids=state.homeFocusIds;
 const order=['paese','rifugio','bivacco','cima','ferrata','falesia'];
 for(const kind of order){for(const x of P.filter(v=>ids.has(v.id)&&v.kind===kind)){items.push({...x,meta:numberInfo(x)});}}
 $('#homeCounter').textContent='/ '+items.length;
 $('#featuredList').innerHTML=items.map(x=>`<button type="button" class="featuredItem" ${x.id?'data-feature="'+esc(x.id)+'"':'data-feature-route="1"'}><span class="featuredGlyph">${glyph[x.kind]||'◇'}</span><span><span class="featuredName">${esc(x.name)}</span><span class="featuredMeta">${esc(prettyKind(x.kind)+' · '+(x.meta||''))}</span></span><span class="featuredArrow">↗</span></button>`).join('');
 $$('[data-feature]').forEach(x=>x.onclick=()=>selectPoint(x.dataset.feature,false));
 const route=$('[data-feature-route]');if(route)route.onclick=()=>{const r=state.homeFocus?.route;if(r?.href)window.open(makeSiteHref(r.href),'_blank','noopener');};
}
function setHomeActive(id){
 const p=P.find(x=>x.id===id);
 if(!p)return;
 $('#homeFocusFoot').innerHTML=`<strong>${esc(p.name)}</strong> · ${esc(numberInfo(p))}<br>Il punto è selezionato. <button class="textBtn" type="button" id="homeOpenDetail">Apri il dossier →</button>`;
 $('#homeOpenDetail').onclick=()=>openDetail(p.id);
 const card=$('#focusPhotoCard');
 const media=p.cover?.url||state.homeFocus?.town?.cover?.url||state.homeFocus?.refuge?.cover?.url;
 if(media && /^https:\/\//.test(media)) card.style.backgroundImage='url("'+media.replace(/\"/g,'')+'")';else card.style.backgroundImage='';
 card.innerHTML=`<small>IN EVIDENZA · ${esc(prettyKind(p.kind).toUpperCase())}</small><strong>${esc(p.name)}</strong><p>${esc(p.kind==='ferrata'?'Riferimento di fonte — non è l’attacco':numberInfo(p))}</p><button type="button" id="focusCardOpen">Apri scheda ↗</button>`;
 card.hidden=state.view!=='home';$('#focusCardOpen').onclick=()=>openDetail(p.id);
 refreshFocusMarkers();
}
function chooseArea(name){const a=areas.find(x=>x.name===name);if(!a)return;state.area=name;flyArea(a);applyFiltersMap();}
function renderCategories(){const e=$('#categoryPicker');e.innerHTML=categories.map(([id,n])=>`<button type="button" class="${state.cat===id?'active':''}" data-cat="${id}" aria-pressed="${state.cat===id}">${n}<span class="count">${P.filter(x=>x.kind===id).length||'·'}</span></button>`).join('');$$('[data-cat]').forEach(x=>x.onclick=()=>setCategory(x.dataset.cat));}
function renderIndex(){
 const count=P.filter(x=>x.kind===state.cat).length,name=categories.find(x=>x[0]===state.cat)?.[1]||'Atlante';
 $('#indexTitle').textContent=name+'.';$('#indexSubtitle').textContent=({rifugio:'Strutture, quote e relazioni territoriali.',bivacco:'Ricoveri, dotazioni documentate e posizione.',cima:'Le montagne, con quota e identità verificata.',ferrata:'Gradi di fonte e punti cartografici, senza false geometrie.',falesia:'Falesie, settori e vie. La precisione prima di tutto.',paese:'Luoghi, accessi e storie del territorio.',sentiero:'Tracce e dislivelli, partendo dalle geometrie effettive.'})[state.cat];
 renderCategories();$('#hasCapacity').closest('label').style.display=['rifugio','bivacco'].includes(state.cat)?'flex':'none';
 const list=ordered(P.filter(x=>x.kind===state.cat));$('#resultsCount').textContent=`${fmt(list.length)} risultati`;$('#resultScope').textContent=state.fullLoaded?'ARCHIVIO AMPLIATO':'DATI REALI · CAMPIONE';
 $('#resultsList').innerHTML=list.slice(0,250).map(p=>`<button type="button" data-result="${esc(p.id)}" class="resultCard ${p.id===state.selected?'active':''}"><span class="resultGlyph">${glyph[p.kind]}</span><span><span class="resultTitle">${esc(p.name)}</span><span class="resultSub">${esc(p.area)}</span><span class="tagRow">${p.kind==='ferrata'?`<span class="gradeTag ${gradeClass(p.extra)}">${esc(p.extra||'Grado n.d.')}</span>`:`<span class="tinyPill">${esc(numberInfo(p))}</span>`}${p.kind==='ferrata'?'<span class="recordNote">Punto di riferimento, non attacco</span>':''}</span></span><span class="resultArrow">↗</span></button>`).join('') || `<div class="emptyResult"><strong>${count?'Nessun risultato corrispondente.':'La categoria non è caricata nella demo.'}</strong><p>${state.cat==='sentiero'?'Importa un GPX o cerca tracciati del catalogo.':'Modifica i filtri o cambia indice.'}</p></div>`;
 $$('[data-result]').forEach(el=>{el.onclick=()=>openDetail(el.dataset.result);el.onmouseenter=()=>highlightPoint(el.dataset.result);el.onmouseleave=()=>highlightPoint(null)});applyFiltersMap();
}
function setCategory(cat){state.cat=cat;state.query='';$('#searchInput').value='';state.filterElevation=false;state.filterCapacity=false;$('#hasElevation').checked=false;$('#hasCapacity').checked=false;state.sort='smart';$('#sortSelect').value='smart';showView('index');frameCurrentIndex();if(cat==='falesia'&&!state.cragsLoaded)loadCrags();if(cat==='sentiero'&&!routeItems.length)loadRealTrail();}
function showView(view){
 if(state.view!==view && state.view==='detail')state.previousView='detail';
 state.view=view;
 for(const id of ['home','index','detail'])$('#'+id+'View').hidden=view!==id;
 $('#navHome').classList.toggle('active',view==='home');$('#navExplore').classList.toggle('active',view==='index');$('#navTrails').classList.toggle('active',view==='index'&&state.cat==='sentiero');
 $('#mapModeName').textContent=view==='home'?'IL TERRITORIO / 3D':view==='index'?'ATLANTE / TOPOGRAFIA 2D':'DOSSIER / RILIEVO 3D';
 $('#weatherChip').hidden=view!=='home';$('#focusPhotoCard').hidden=view!=='home';$('#mapOverlay').style.opacity=view==='home'?'0.49':'0';
 $('#terrainMode').hidden=view==='index';$('#btnBase').hidden=view==='index';state.mode3d=view!=='index';updateModeButtons();
 const targetBase=view==='home'?'satellite':'topo';if(state.base!==targetBase){state.base=targetBase;setBasemap(targetBase)}else{configureMapAppearance();applyFiltersMap()}
 $('#baseLabel').textContent=state.base==='satellite'?'Satellite':'Topografica';$('#scrollPane').scrollTop=0;$('#app').classList.remove('mapExpanded');$('#mobileMapToggle').textContent='Mappa ↗';
 if(view==='home'){renderFeatured();if(current()&&state.homeFocusIds.has(state.selected))setHomeActive(state.selected);else{const p=P.find(x=>state.homeFocusIds.has(x.id));if(p){state.selected=p.id;setHomeActive(p.id)}}refreshWeatherSoon(1050)}
 if(view==='index'){renderIndex();}if(view==='detail'){renderDetail()}showTrack();
 refreshFocusMarkers();
}
function openDetail(id){const p=P.find(x=>x.id===id);if(!p)return;state.detailFromHome=state.view==='home';state.selected=id;state.tab='overview';state.cat=p.kind;showView('detail');focusCurrent(true);}
function renderDetail(){
 const p=current();if(!p)return;
 $('#detailEyebrow').textContent=prettyKind(p.kind).toUpperCase()+' / DOSSIER GEOGRAFICO';$('#detailName').textContent=p.name;
 const tag=$('#detailTag');tag.textContent=p.kind==='sentiero'?'NON SPIANA':p.kind==='ferrata'?'VAI BOMBER':p.kind==='cima'?'STRATTONA':'MERENDEROS';
 tag.className='tiltTag tinyTilt '+(p.kind==='ferrata'?gradeClass(p.extra):'');
 $('#detailDeck').textContent=description(p);$('#detailOriginal').href=p.href||'#';$('#detailOriginal').style.display=p.href?'inline-flex':'none';$('#detailSave').textContent=saveSet.has(p.id)?'✓ Salvato':'+ Salva';
 const metrics=[{v:p.alt!=null?fmt(p.alt)+' m':'—',t:'Quota'}, {v:p.kind==='sentiero'&&p.km?p.km.toFixed(1)+' km':p.extra!=null?String(p.extra):'—',t:p.kind==='ferrata'?'Grado di fonte':p.kind==='sentiero'?'Lunghezza':'Posti / altro'}, {v:p.kind==='sentiero'&&p.gain!=null?'+'+fmt(p.gain)+' m':p.kind==='ferrata'?'Dossier G2':p.origin==='summits-g2'?'G2':p.origin?.includes('repo')?'OSM':'G1',t:p.kind==='sentiero'?'Dislivello':'Tipo di dato'}];
 $('#detailMetrics').innerHTML=metrics.map(x=>`<div class="detailMetric"><strong>${esc(x.v)}</strong><span>${esc(x.t)}</span></div>`).join('');
 $$('[data-detailtab]').forEach(x=>{x.classList.toggle('active',x.dataset.detailtab===state.tab);x.setAttribute('aria-selected',String(x.dataset.detailtab===state.tab))});const pane=$('#detailChapters');
 if(state.tab==='overview')pane.innerHTML=`<div class="detailChapter"><h3>Il luogo.</h3><p>${esc(description(p))}</p></div><div class="detailChapter"><h3>La mappa, senza supposizioni.</h3><p>${esc(p.kind==='ferrata'?'Il punto è il riferimento dell’intero itinerario, non l’attacco o il tracciato tecnico. Non sono state inventate geometrie.':p.kind==='sentiero'?'La linea rosa segue un percorso GPS letto dal catalogo o da un GPX. Il percorso non certifica apertura o sicurezza.':'La posizione rappresenta la geolocalizzazione presente nell’archivio. Il 3D è esplorativo e non certifica l’accesso.')}</p></div>`;
 else if(state.tab==='data')pane.innerHTML=`<dl>${[['Categoria',prettyKind(p.kind)],['Area geografica',p.area],['Latitudine',p.lat.toFixed(6)],['Longitudine',p.lng.toFixed(6)],['Quota',p.alt!=null?fmt(p.alt)+' m':'Non disponibile'],['Provenienza',p.origin||'Archivio pubblico'],['Identità stabile',p.slug||p.id],['Precisazione',p.kind==='ferrata'?'Punto di fonte, non attacco':'Geolocalizzazione del record']].map(([k,v])=>`<div class="factRow"><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;
 else{const near=P.filter(x=>x.id!==p.id&&Number.isFinite(x.lat)&&Number.isFinite(x.lng)).map(x=>({...x,distance:haversine([p.lng,p.lat],[x.lng,x.lat])})).sort((a,b)=>a.distance-b.distance).slice(0,9);pane.innerHTML=`<div class="detailChapter"><h3>Qui intorno.</h3><p>Distanze indicative in linea d'aria, non relazioni di accesso.</p></div>`+near.map(x=>`<button type="button" class="relatedButton" data-related="${esc(x.id)}"><strong>${esc(x.name)}</strong><span>${(x.distance/1000).toFixed(1)} km ↗</span></button>`).join('');$$('[data-related]').forEach(x=>x.onclick=()=>openDetail(x.dataset.related))}
 $('#routeDetailAction').hidden=p.kind!=='sentiero';$('#routeProfile').hidden=p.kind!=='sentiero';if(p.kind==='sentiero')renderElevationProfile(p);applyFiltersMap();
}
function description(p){if(p.kind==='rifugio')return 'Un punto d’appoggio sul territorio di '+p.area+'. Posizione e quota provengono dal catalogo, eventuali aperture e servizi vanno verificati direttamente.';if(p.kind==='bivacco')return 'Ricovero di montagna geolocalizzato nel territorio di '+p.area+'. La presenza nella mappa non certifica disponibilità né condizioni d’uso.';if(p.kind==='cima')return 'Una cima delle Alpi, con quota e posizione documentate. L’accessibilità non si deduce dalla sola vicinanza ai sentieri.';if(p.kind==='ferrata')return 'Dossier informativo della via ferrata nella zona di '+p.area+'. Il punto cartografico è un riferimento della fonte e non identifica attacco, uscita né linea della ferrata.';if(p.kind==='falesia')return 'Sito di arrampicata geolocalizzato. La posizione del sito non va attribuita automaticamente ai singoli settori o tiri.';if(p.kind==='paese')return 'Località documentata nel catalogo territoriale di Cima Becco. La vicinanza a un percorso non implica un accesso verificato.';if(p.kind==='sentiero')return 'Traccia cartografica ottenuta dal catalogo Cima Becco o dal GPX importato. Le quote e le distanze visualizzate non certificano la percorribilità.';return 'Elemento territoriale documentato.';}
function selectPoint(id,fly){const p=P.find(x=>x.id===id);if(!p)return;state.selected=id;if(state.view!=='home')state.area=p.area;applyFiltersMap();if(state.view==='home'){setHomeActive(id);showFocusPopup(p);if(fly)focusCurrent(true);}else if(fly)focusCurrent(true);}
function highlightPoint(id){state.hoveredId=id;const m=state.map;if(!m?.isStyleLoaded())return;if(m.getLayer('cb-hover'))m.setFilter('cb-hover',['==',['get','id'],id||'__none__']);}
function haversine(a,b){const r=Math.PI/180,dy=(b[1]-a[1])*r,dx=(b[0]-a[0])*r,q=Math.sin(dy/2)**2+Math.cos(a[1]*r)*Math.cos(b[1]*r)*Math.sin(dx/2)**2;return 12742000*Math.asin(Math.min(1,Math.sqrt(q)))}
function duration(ms){return mm?0:ms}
function flyArea(a){if(!state.mapReady)return;const m=state.map;if(state.view==='home'&&state.homeFocusIds.size){frameDailyFocus(true);return;}m.flyTo({center:a.center,zoom:state.view==='home'?a.zoom:11.5,pitch:state.mode3d?a.pitch:0,bearing:state.mode3d?a.bearing:0,duration:duration(2250),speed:.62,curve:1.35,essential:true});}
function focusCurrent(animate=true){
 const p=current(),m=state.map;if(!m?.isStyleLoaded()||!p)return;
 if(p.kind==='sentiero'&&p.coordinates?.length>1){orientRoute(p,animate);return;}
 const a=areaFor(p),terrainAngle=chooseVisibleBearing(p,a.bearing||0);
 const z=state.view==='home'?12.4:13.6;
 m.flyTo({center:[p.lng,p.lat],zoom:z,pitch:state.mode3d?(state.view==='home'?60:57):0,bearing:state.mode3d?terrainAngle:0,speed:.7,curve:1.32,duration:animate?duration(2250):0,essential:true});
}
function setBasemap(style){const m=state.map;$('#baseLabel').textContent=style==='satellite'?'Satellite':'Topografica';if(!m)return;const url=style==='satellite'?'mapbox://styles/mapbox/standard-satellite':'mapbox://styles/mapbox/standard';if(state.mapStyle===url)return;state.mapStyle=url;state.isChangingStyle=true;showLoading('Cambio cartografia…');try{m.setStyle(url)}catch(e){showLoading('',false);toast('Cambio stile non riuscito: '+e.message)}}
function updateModeButtons(){$('#btn3D').classList.toggle('active',state.mode3d);$('#btn2D').classList.toggle('active',!state.mode3d);$('#btn3D').setAttribute('aria-pressed',String(state.mode3d));$('#btn2D').setAttribute('aria-pressed',String(!state.mode3d));}
function setMode(mode3d){
 if(state.view==='index')mode3d=false;
 state.mode3d=mode3d;updateModeButtons();const m=state.map;if(!m?.isStyleLoaded())return;
 try{m.setTerrain(mode3d?{source:'cb-terrain',exaggeration:initial[state.view]}:null)}catch(e){console.warn('Terrain mode',e)}
 const pitch=mode3d?(state.view==='home'?62:57):0;
 m.easeTo({pitch,bearing:mode3d?m.getBearing():0,duration:duration(1050),essential:true});
}
function configureMapAppearance(){
 const m=state.map;if(!m?.isStyleLoaded())return;
 for(const [k,v] of [['showPointOfInterestLabels',false],['showTransitLabels',false],['showRoadLabels',false],['show3dObjects',false],['showPlaceLabels',true]]){try{m.setConfigProperty('basemap',k,v)}catch{}}
 try{if(!m.getSource('cb-terrain'))m.addSource('cb-terrain',{type:'raster-dem',url:'mapbox://mapbox.mapbox-terrain-dem-v1',tileSize:512,maxzoom:14});m.setTerrain(state.mode3d?{source:'cb-terrain',exaggeration:initial[state.view]}:null)}catch(e){console.warn('Terrain:',e)}
 if(state.base==='topo'){
  try{if(!m.getLayer('cb-shade'))m.addLayer({id:'cb-shade',type:'hillshade',source:'cb-terrain',slot:'middle',paint:{'hillshade-exaggeration':.4,'hillshade-shadow-color':'#adc6b0','hillshade-highlight-color':'#fafdfa','hillshade-accent-color':'#d7e5d7'}})}catch(e){console.warn('Hillshade',e.message)}
  // Mapbox Terrain v2: contour lines + real ele labels, no simulated elevations.
  try{if(!m.getSource('cb-contours'))m.addSource('cb-contours',{type:'vector',url:'mapbox://mapbox.mapbox-terrain-v2'});}catch(e){console.warn('Topo terrain-v2',e)}
  try{if(!m.getLayer('cb-contour-lines'))m.addLayer({id:'cb-contour-lines',type:'line',source:'cb-contours','source-layer':'contour',slot:'top',filter:['!=',['get','index'],-1],minzoom:9,paint:{'line-color':'#7d9c8b','line-opacity':['interpolate',['linear'],['zoom'],9,0.12,11,0.29,13,0.43,15,0.55],'line-width':['interpolate',['linear'],['zoom'],9,.35,12,.55,15,1.05]}})}catch(e){console.warn('Isoipse line',e)}
  try{if(!m.getLayer('cb-contour-elevation'))m.addLayer({id:'cb-contour-elevation',type:'symbol',source:'cb-contours','source-layer':'contour',slot:'top',minzoom:11.7,filter:['any',['==',['get','index'],5],['==',['get','index'],10]],layout:{'symbol-placement':'line','symbol-spacing':400,'text-field':['concat',['to-string',['get','ele']],' m'],'text-size':11,'text-font':['Open Sans Regular','Arial Unicode MS Regular'],'text-rotation-alignment':'map','text-keep-upright':true,'text-max-angle':25},paint:{'text-color':'#4b7560','text-halo-color':'#f7faf6','text-halo-width':1.6,'text-opacity':['interpolate',['linear'],['zoom'],11.7,0,12.5,.87,15,1]}})}catch(e){console.warn('Isoipse quote',e)}
 }
 try{if(!m.getSource('cb-pois'))m.addSource('cb-pois',{type:'geojson',data:geoCollection(relevant()),cluster:state.view==='index',clusterRadius:40,clusterMaxZoom:10.8})}catch(e){console.warn('POI source',e)}
 const source='cb-pois',add=spec=>{try{if(!m.getLayer(spec.id))m.addLayer(spec)}catch(e){console.warn('Layer',spec.id,e)}};
 add({id:'cb-cluster-ring',type:'circle',source,slot:'top',filter:['has','point_count'],paint:{'circle-color':'#fff','circle-radius':['step',['get','point_count'],17,25,21,80,26]}});
 add({id:'cb-cluster',type:'circle',source,slot:'top',filter:['has','point_count'],paint:{'circle-color':'#214a38','circle-radius':['step',['get','point_count'],13,25,17,80,22]}});
 add({id:'cb-cluster-label',type:'symbol',source,slot:'top',filter:['has','point_count'],layout:{'text-field':['get','point_count_abbreviated'],'text-size':12,'text-font':['Open Sans Bold','Arial Unicode MS Bold']},paint:{'text-color':'#fff'}});
 const unclustered=['!',['has','point_count']],radius=['interpolate',['linear'],['zoom'],7,3.8,9,5.2,11,7.2,13,10.2,16,14.2];
 add({id:'cb-marker-halo',type:'circle',source,slot:'top',filter:unclustered,paint:{'circle-color':'#fff','circle-radius':['interpolate',['linear'],['zoom'],7,5.7,9,7.6,11,10.2,13,13.4,16,18.3],'circle-opacity':.95}});
 add({id:'cb-marker',type:'circle',source,slot:'top',filter:unclustered,paint:{'circle-color':['match',['get','kind'],'cima','#1e7154','ferrata','#b74862','bivacco','#557b70','falesia','#cf6b83','sentiero','#f12d7a','#184b38'],'circle-radius':radius,'circle-opacity':.97}});
 add({id:'cb-marker-core',type:'circle',source,slot:'top',filter:unclustered,paint:{'circle-color':'#fff','circle-radius':['interpolate',['linear'],['zoom'],7,.55,10,1.05,13,2.1,16,3.1]}});
 add({id:'cb-marker-label',type:'symbol',source,slot:'top',filter:unclustered,minzoom:13.4,layout:{'text-field':['get','name'],'text-size':12,'text-offset':[0,1.5],'text-anchor':'top','text-max-width':12,'text-optional':true,'text-font':['Open Sans Semibold','Arial Unicode MS Regular']},paint:{'text-color':'#173e2e','text-halo-color':'#f6faf3','text-halo-width':2}});
 add({id:'cb-hover',type:'circle',source,slot:'top',filter:['==',['get','id'],'__none__'],paint:{'circle-radius':['interpolate',['linear'],['zoom'],7,10,12,19,15,27],'circle-color':'#eb2877','circle-opacity':.17,'circle-stroke-width':2,'circle-stroke-color':'#eb2877'}});
 add({id:'cb-selected-halo',type:'circle',source,slot:'top',filter:['==',['get','id'],state.selected],paint:{'circle-radius':['interpolate',['linear'],['zoom'],7,10,12,20,16,33],'circle-color':'#f22d7a','circle-opacity':.16}});
 add({id:'cb-selected',type:'circle',source,slot:'top',filter:['==',['get','id'],state.selected],paint:{'circle-radius':['interpolate',['linear'],['zoom'],7,5.5,12,11.3,16,17],'circle-color':'#f22d7a','circle-stroke-color':'#fff','circle-stroke-width':2.5}});
 if(!m.getSource('cb-track'))m.addSource('cb-track',{type:'geojson',data:emptyTrack(),lineMetrics:true});
 add({id:'cb-track-outline',type:'line',source:'cb-track',slot:'top',layout:{'line-join':'round','line-cap':'round'},paint:{'line-color':'#fff','line-opacity':.98,'line-width':['interpolate',['linear'],['zoom'],8,4,12,7,15,10]}});
 add({id:'cb-track-line',type:'line',source:'cb-track',slot:'top',layout:{'line-join':'round','line-cap':'round'},paint:{'line-color':'#e82777','line-opacity':.99,'line-width':['interpolate',['linear'],['zoom'],8,2,12,4,15,6]}});
 if(!m.getSource('cb-route-cursor'))m.addSource('cb-route-cursor',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
 add({id:'cb-route-cursor-dot',type:'circle',source:'cb-route-cursor',slot:'top',paint:{'circle-color':'#f2297b','circle-radius':7,'circle-stroke-color':'#fff','circle-stroke-width':3}});
 registerMapListenersOnce();showTrack();applyFiltersMap();refreshFocusMarkers();if(state.view==='home')applyWeather();else clearWeatherFromMap();state.isChangingStyle=false;showLoading('',false);
}
function emptyTrack(){return {type:'FeatureCollection',features:[]}}
function showTrack(){const m=state.map;if(!m?.isStyleLoaded()||!m.getSource('cb-track'))return;const p=state.view==='detail'?current():null;const coords=state.view==='home'?state.homeRouteCoordinates:(p?.kind==='sentiero'?p.coordinates:null);m.getSource('cb-track').setData(coords?.length>1?{type:'Feature',properties:{},geometry:{type:'LineString',coordinates:coords.map(x=>x.slice(0,2))}}:emptyTrack());}
function registerMapListenersOnce(){
 const m=state.map;if(state.markerListenersAdded)return;state.markerListenersAdded=true;
 for(const layer of ['cb-marker','cb-selected']){
 m.on('click',layer,e=>{if(state.view==='home')return;const id=e.features?.[0]?.properties?.id;if(id)openDetail(id)});
 m.on('mouseenter',layer,e=>{if(state.view==='home')return;m.getCanvas().style.cursor='pointer';const f=e.features?.[0];if(f)mapHover(f.properties.id,e.point)});
 m.on('mousemove',layer,e=>{if(state.view==='home')return;const f=e.features?.[0];if(f)mapHover(f.properties.id,e.point)});
 m.on('mouseleave',layer,()=>{m.getCanvas().style.cursor='';hidePreview()});
 }
 m.on('click','cb-cluster',e=>{const f=e.features?.[0];if(!f)return;const src=m.getSource('cb-pois');if(src?.getClusterExpansionZoom){Promise.resolve(src.getClusterExpansionZoom(f.properties.cluster_id)).then(z=>{if(typeof z==='number')m.easeTo({center:f.geometry.coordinates,zoom:Math.min(z+.2,15),duration:duration(900)})}).catch(()=>{})}});
 m.on('zoom',syncFocusPinScale);m.on('moveend',updateFocusOcclusion);
}
function mapHover(id,point){if(state.hoveredId!==id){highlightPoint(id)}const p=P.find(x=>x.id===id);if(!p)return;const e=$('#mapPreview');e.innerHTML=`<span class="previewKicker">${esc(prettyKind(p.kind))}</span><strong>${esc(p.name)}</strong><span>${esc(numberInfo(p))} · clicca per aprire</span>`;e.hidden=false;const w=$('#mapPane').clientWidth,h=$('#mapPane').clientHeight;const x=Math.max(138,Math.min(w-138,point.x));const y=Math.max(110,Math.min(h-50,point.y-92));e.style.left=x+'px';e.style.top=y+'px';e.style.transform='translate(-50%,-50%)';}
function hidePreview(){$('#mapPreview').hidden=true;highlightPoint(null)}
function clearWeatherFromMap(){const m=state.map;if(!m?.isStyleLoaded())return;clearTimeout(state.weatherTransitionTimer);state.weatherEffectsKey=null;try{m.setSnow(null);m.setRain(null);m.setFog(null);m.setConfigProperty('basemap','lightPreset','day')}catch{}}
function weatherMode(w){const c=w?.current;if(!c)return 'clear';if(c.snowfall>0||[71,73,75,77,85,86].includes(c.weather_code))return 'snow';if(c.precipitation>0||[51,53,55,61,63,65,66,67,80,81,82,95,96,99].includes(c.weather_code))return 'rain';if([45,48].includes(c.weather_code)||c.cloud_cover>96&&c.relative_humidity_2m>94)return 'fog';return 'clear'}
function dayPreset(w){const c=w?.current;if(!c)return 'day';const now=c.time, rise=w.daily?.sunrise?.[0], set=w.daily?.sunset?.[0];if(!now||!rise||!set)return c.is_day===0?'night':'day';const t=v=>Number(v.slice(11,13))*60+Number(v.slice(14,16));const h=t(now);return h<t(rise)-30||h>t(set)+30?'night':h<t(rise)+38?'dawn':h>t(set)-38?'dusk':'day';}
function applyWeather(){
 const m=state.map;if(!m?.isStyleLoaded()||state.view!=='home')return;
 const w=state.weather,mode=weatherMode(w),light=dayPreset(w),key=mode+'/'+light;
 if(state.weatherEffectsKey===key)return;
 const oldKey=state.weatherEffectsKey;state.weatherEffectsKey=key;
 const overlay=$('#mapOverlay');overlay.dataset.climate=mode;overlay.dataset.light=light;
 clearTimeout(state.weatherTransitionTimer);
 state.weatherTransitionTimer=setTimeout(()=>{
  if(state.view!=='home'||state.weatherEffectsKey!==key)return;
  try{m.setConfigProperty('basemap','lightPreset',light)}catch{}
  try{m.setFog(mode==='fog'?{range:[-.5,1.9],color:'#edf3f0','high-color':'#eef4ef','space-color':'#f0f3f0','horizon-blend':.55}:{range:[-1,2],color:light==='night'?'#1a2e3e':'#dfeae3','high-color':light==='night'?'#24354a':'#b8d3d5','space-color':light==='night'?'#142839':'#d6ecf0','horizon-blend':.28})}catch{}
  try{m.setRain(mode==='rain'?{density:['interpolate',['linear'],['zoom'],10,.06,12,.3,15,.53],intensity:.7,opacity:.46,color:'#d4dfe3',direction:[0,80],'droplet-size':[2.7,13]}:null)}catch{}
  try{m.setSnow(mode==='snow'?{density:['interpolate',['linear'],['zoom'],10,.12,12,.39,15,.59],intensity:.72,opacity:.7,color:'#fff','flake-size':.65,direction:[0,45]}:null)}catch{}
 },oldKey?900:120);
}
function updateWeatherUI(message){const chip=$('#weatherChip');if(state.view!=='home')return;const w=state.weather,mode=weatherMode(w),name={clear:'Sereno / variabile',rain:'Pioggia',snow:'Neve',fog:'Nebbia'}[mode];$('#weatherIcon').textContent={clear:'☀',rain:'☂',snow:'❄',fog:'≋'}[mode]||'◌';$('#weatherLabel').textContent=message||'METEO · CENTRO DELLA CAMERA';$('#weatherValue').textContent=w?.current?`${Math.round(w.current.temperature_2m)}° · ${name}`:'Meteo in aggiornamento';$('#weatherSub').textContent=w?.current?`${state.wxLocation?.lat.toFixed(2)}° N, ${state.wxLocation?.lng.toFixed(2)}° E · ${w.current.time?.slice(11,16)||'ora non nota'}`:'Seleziona un territorio o sposta la mappa';chip.title='Condizioni correnti Open-Meteo sul centro geografico della mappa; non è una previsione sul percorso in quota.';applyWeather();}
function refreshWeatherSoon(ms=1300){if(state.view!=='home'||!state.mapReady)return;clearTimeout(state.wxTimer);state.wxTimer=setTimeout(fetchWeather,ms)}
async function fetchWeather(force=false){const m=state.map;if(!m||state.view!=='home')return;const ctr=m.getCenter(),lat=Number(ctr.lat),lng=Number(ctr.lng);if(!Number.isFinite(lat)||!Number.isFinite(lng))return;const key=(Math.round(lat*20)/20).toFixed(2)+','+(Math.round(lng*20)/20).toFixed(2);state.wxLocation={lat,lng};const cached=state.wxCache.get(key);if(!force&&cached&&Date.now()-cached.at<9*60*1000){state.weather=cached.data;state.wxLastKey=key;updateWeatherUI();return}if(state.wxAbort)state.wxAbort.abort();const ctl=new AbortController();state.wxAbort=ctl;updateWeatherUI('METEO · LETTURA DELLA ZONA');const url='https://api.open-meteo.com/v1/forecast?latitude='+lat.toFixed(5)+'&longitude='+lng.toFixed(5)+'&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code,is_day,precipitation,snowfall,cloud_cover&daily=sunrise,sunset&timezone=auto';try{const r=await fetch(url,{signal:ctl.signal});if(!r.ok)throw Error('HTTP '+r.status);const data=await r.json();if(ctl.signal.aborted||state.view!=='home')return;state.weather=data;state.wxLastKey=key;state.wxCache.set(key,{data,at:Date.now()});updateWeatherUI()}catch(err){if(ctl.signal.aborted)return;state.weather=null;updateWeatherUI('METEO · NON DISPONIBILE');$('#weatherValue').textContent='Servizio non raggiungibile';$('#weatherSub').textContent='La mappa resta disponibile';console.info('Open-Meteo',err.message)}}
function initMap(){
 if(!TOKEN){$('#fallbackReason').textContent='Anteprima senza token Mapbox: la grafica Terra Forma è consultabile, la mappa 3D richiede il token pubblico limitato al dominio.';setStatus('Mapbox non configurato');return}
 if(!window.mapboxgl){$('#fallbackReason').textContent='Libreria Mapbox non raggiungibile. Controlla la rete.';setStatus('Mapbox non raggiungibile');return}
 if(location.protocol==='file:'||location.origin==='null'){$('#fallbackReason').textContent='Usa il launcher HTTP: il Web Worker Mapbox può essere bloccato su file://';setStatus('Avvia tramite HTTP');return}
 if(!mapboxgl.supported()){$('#fallbackReason').textContent='WebGL non disponibile su questo dispositivo.';return}
 try{
 state.mapStyle='mapbox://styles/mapbox/standard-satellite';const c=state.homeFocus?.center;const center=c?[c.lng,c.lat]:[12.311,46.625];
 const m=state.map=new mapboxgl.Map({container:'map',accessToken:TOKEN,style:state.mapStyle,center,zoom:9.5,pitch:0,bearing:0,antialias:true,maxPitch:85,fadeDuration:180,attributionControl:true});
 m.on('style.load',configureMapAppearance);
 m.once('load',()=>{state.mapReady=true;$('#mapFallback').classList.add('hidden');setStatus('Mapbox · geografia reale');showLoading('',false);if(!state.mapIntroDone)runIntro();refreshWeatherSoon(1250);refreshFocusMarkers()});
 m.on('moveend',()=>{if(state.view==='home')refreshWeatherSoon(1600)});
 m.on('error',e=>{const msg=String(e?.error?.message||'');if(!state.mapReady&&/token|401|403|unauthorized|forbidden/i.test(msg)){$('#fallbackReason').textContent='Token non autorizzato per questa origine. Controlla le restrizioni Mapbox.';setStatus('Mapbox token non autorizzato')}if(!state.mapReady&&/worker|cross.origin|securityerror/i.test(msg)){$('#fallbackReason').textContent='Worker Mapbox bloccato: usa il launcher HTTP locale.';setStatus('Worker Mapbox bloccato')}});
 m.addControl(new mapboxgl.NavigationControl({showCompass:false}),'bottom-right');
 setTimeout(()=>{if(!state.mapReady)$('#fallbackReason').textContent='La mappa non ha terminato l’avvio. Controlla rete, token, WebGL e console.'},25000);
 }catch(e){$('#fallbackReason').textContent='Avvio Mapbox non riuscito: '+e.message;setStatus('Errore di inizializzazione');console.error(e)}
}
function runIntro(){
 state.mapIntroDone=true;const m=state.map;if(!m||!state.mapReady)return;
 const a=focusCameraTarget();if(mm){m.jumpTo({center:a.center,zoom:a.zoom,pitch:a.pitch,bearing:a.bearing});return;}
 m.jumpTo({center:a.center,zoom:Math.max(8.7,a.zoom-2.0),pitch:0,bearing:0});
 setTimeout(()=>{if(state.view==='home')m.easeTo({center:a.center,zoom:a.zoom,pitch:a.pitch,bearing:a.bearing,duration:4000,easing:t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2,essential:true});},750);
}
function toggleDetailFavorite(){const p=current();if(!p)return;if(saveSet.has(p.id))saveSet.delete(p.id);else saveSet.add(p.id);try{localStorage.setItem('cb-tf5-saved',JSON.stringify([...saveSet]))}catch{}$('#detailSave').textContent=saveSet.has(p.id)?'✓ Salvato':'+ Salva';toast(saveSet.has(p.id)?'Aggiunto ai preferiti della demo':'Rimosso dai preferiti')}
function bearingForRoute(coords){if(coords.length<2)return 0;let a=coords[0],b=coords.at(-1),d=haversine(a,b);if(d<400){let minx=180,maxx=-180,miny=90,maxy=-90;for(const x of coords){minx=Math.min(minx,x[0]);maxx=Math.max(maxx,x[0]);miny=Math.min(miny,x[1]);maxy=Math.max(maxy,x[1]);}a=[minx,miny];b=[maxx,maxy]}const dx=(b[0]-a[0])*Math.cos((a[1]+b[1])/2*Math.PI/180);const dy=b[1]-a[1];return (Math.atan2(dx,dy)*180/Math.PI-20+360)%360}
function boundsCoords(coords){let x1=180,x2=-180,y1=90,y2=-90;for(const x of coords){if(!Number.isFinite(x[0])||!Number.isFinite(x[1]))continue;x1=Math.min(x1,x[0]);x2=Math.max(x2,x[0]);y1=Math.min(y1,x[1]);y2=Math.max(y2,x[1])}return [[x1,y1],[x2,y2]]}
function orientRoute(p,animate){
 if(!state.mapReady||!p.coordinates?.length)return;
 const m=state.map,bb=boundsCoords(p.coordinates),mean=p.coordinates[Math.floor(p.coordinates.length/2)],bear=state.mode3d?chooseVisibleBearing({lng:mean[0],lat:mean[1]},bearingForRoute(p.coordinates)):0;
 try{m.fitBounds(bb,{bearing:bear,pitch:state.mode3d?54:0,padding:{top:130,bottom:120,left:85,right:85},maxZoom:14.1,duration:animate?duration(2450):0,essential:true})}catch(e){console.warn('route framing',e)}
}
function showRouteCursor(coords,index){const m=state.map;if(!m?.getSource('cb-route-cursor'))return;const p=coords[index];m.getSource('cb-route-cursor').setData({type:'FeatureCollection',features:p?[{type:'Feature',properties:{},geometry:{type:'Point',coordinates:p.slice(0,2)}}]:[]})}
function renderElevationProfile(p){const coords=p.coordinates||[],heights=coords.map(x=>Number(x[2])).filter(x=>Number.isFinite(x)&&x>-100&&x<9000);const svg=$('#profileSvg');if(heights.length<2){svg.innerHTML='';$('#profileNote').textContent='La traccia non contiene quote GPS utilizzabili.';return}const min=Math.min(...heights),max=Math.max(...heights),range=Math.max(max-min,25);const valid=coords.map((x,i)=>({i,z:Number(x[2])})).filter(x=>Number.isFinite(x.z)&&x.z>-100&&x.z<9000);const n=valid.length;const d=valid.map((q,j)=>(j?'L':'M')+(10+j/(n-1)*420).toFixed(1)+','+(97-(q.z-min)/range*84).toFixed(1)).join(' ');svg.innerHTML=`<path d="${d}" stroke="#d93479" stroke-width="2.8" fill="none" vector-effect="non-scaling-stroke" stroke-linecap="round"/><path d="M10 97H430" stroke="#cfdcd0" stroke-width="1"/><text x="10" y="108" font-size="9" fill="#8da590">${Math.round(min)} m</text><text x="430" y="10" text-anchor="end" font-size="9" fill="#8da590">${Math.round(max)} m</text>`;$('#profileNote').textContent='Muovi il cursore sul grafico per evidenziare il punto corrispondente sulla mappa.';svg.onpointermove=e=>{const rect=svg.getBoundingClientRect(),t=Math.max(0,Math.min(1,(e.clientX-rect.left)/rect.width));showRouteCursor(coords,valid[Math.round(t*(n-1))].i)};svg.onpointerleave=()=>showRouteCursor(coords,-1)}
function stopRouteAnimation(){if(state.routeAnimation)cancelAnimationFrame(state.routeAnimation);state.routeAnimation=null;$('#routePlayBtn').textContent='▶ Sorvola la traccia'}
function animateRoute(){const p=current();if(p?.kind!=='sentiero'||!p.coordinates?.length||!state.mapReady)return;if(state.routeAnimation){stopRouteAnimation();return}const coords=p.coordinates,run=16000,begin=performance.now();$('#routePlayBtn').textContent='Ⅱ Interrompi';function frame(now){if(!state.routeAnimation)return;const t=Math.min(1,(now-begin)/run);const i=Math.min(coords.length-1,Math.floor(t*(coords.length-1)));if(now-(frame.last||0)>100){const xy=coords[i],next=coords[Math.min(i+3,coords.length-1)];const dx=(next[0]-xy[0])*Math.cos(xy[1]*Math.PI/180),dy=(next[1]-xy[1]);const bearing=Math.atan2(dx,dy)*180/Math.PI;state.map.jumpTo({center:xy.slice(0,2),zoom:14.3,pitch:state.mode3d?67:0,bearing:state.mode3d?bearing:0});showRouteCursor(coords,i);frame.last=now}if(t<1)state.routeAnimation=requestAnimationFrame(frame);else stopRouteAnimation()}state.routeAnimation=requestAnimationFrame(frame)}
function readGPX(txt){const dom=new DOMParser().parseFromString(txt,'application/xml');if(dom.querySelector('parsererror'))throw Error('GPX XML non valido');let pts=[...dom.querySelectorAll('trkpt')];if(pts.length<2)pts=[...dom.querySelectorAll('rtept')];if(pts.length<2)throw Error('Traccia troppo corta');if(pts.length>60000)throw Error('Limite: 60.000 punti');const every=Math.max(1,Math.ceil(pts.length/1300));return pts.filter((_,i)=>i%every===0||i===pts.length-1).map(n=>[Number(n.getAttribute('lon')),Number(n.getAttribute('lat')),Number(n.querySelector('ele')?.textContent)]).filter(x=>Number.isFinite(x[0])&&Number.isFinite(x[1])&&Math.abs(x[0])<=180&&Math.abs(x[1])<=90)}
function addRoute(route,from){const coords=(route.coordinates||route.coords||[]).filter(x=>Array.isArray(x)&&x.length>=2&&Number.isFinite(+x[0])&&Number.isFinite(+x[1]));if(coords.length<2)throw Error('Geometria non disponibile');const midpoint=coords[Math.floor(coords.length/2)],length=coords.reduce((s,p,i)=>i?s+haversine(coords[i-1],p):0,0)/1000;let elevations=coords.map(x=>Number(x[2])).filter(x=>Number.isFinite(x)&&x>0);let gain=null;if(elevations.length>1){gain=0;for(let i=1;i<elevations.length;i++)gain+=Math.max(0,elevations[i]-elevations[i-1])}const slug=route.slug||'gpx-'+Date.now();const p={id:'route-'+slug,name:route.name||'Traccia GPX importata',kind:'sentiero',area:'Traccia georeferenziata',lat:midpoint[1],lng:midpoint[0],alt:null,extra:null,slug,coordinates:coords,km:length,gain:gain!=null?Math.round(gain):null,origin:from,href:from==='catalogo'?SITE+'route/'+encodeURIComponent(slug)+'/':null};if(!P.some(x=>x.id===p.id))P.unshift(p);routeItems=P.filter(x=>x.kind==='sentiero');state.selected=p.id;state.cat='sentiero';state.area=p.area;showView('detail');showTrack();orientRoute(p,true);toast(`Traccia reale: ${p.name} · ${length.toFixed(1)} km`)}
async function loadRealTrail(){if(state.trailLoading)return;state.trailLoading=true;showLoading('Cerco una traccia reale nel catalogo a celle…');const ctr=state.map?.getCenter();const lat=ctr?.lat??46.62,lng=ctr?.lng??12.31;try{let root=REMOTE;let response=await fetch(root+'routes-manifest.json');if(!response.ok)throw Error('Manifest '+response.status);const man=await response.json();if(!Array.isArray(man.tiles))throw Error('Manifest non valido');const tiles=man.tiles.filter(t=>{const [s,w,n,e]=t.bbox||[];return lat>=s-.07&&lat<=n+.07&&lng>=w-.07&&lng<=e+.07}).slice(0,3);if(!tiles.length)throw Error('Nessuna cella con tracciati in questa area');const files=tiles.flatMap(t=>t.files||[]).slice(0,3);if(!files.length)throw Error('Cella senza file');let found=[];for(const path of files){try{const r=await fetch(root+path);if(!r.ok)continue;const d=await r.json();found.push(...(d.routes||[]).filter(x=>x.coordinates?.length>5))}catch(e){console.warn('tile',e)}}if(!found.length)throw Error('Nessun percorso leggibile nella cella');const scored=found.map(x=>{let pt=x.coordinates[Math.floor(x.coordinates.length/2)];return {x,dist:haversine([lng,lat],pt)}}).sort((a,b)=>a.dist-b.dist);for(const q of scored.slice(0,12)){try{if(!P.some(y=>y.id==='route-'+q.x.slug)){const coords=q.x.coordinates,mid=coords[Math.floor(coords.length/2)];const km=coords.reduce((s,p,i)=>i?s+haversine(coords[i-1],p):0,0)/1000;P.push({id:'route-'+q.x.slug,name:q.x.name||q.x.title||'Sentiero documentato',kind:'sentiero',area:'Sentieri della zona',lat:mid[1],lng:mid[0],slug:q.x.slug,coordinates:coords,km,alt:null,extra:null,origin:'catalogo',href:SITE+'route/'+encodeURIComponent(q.x.slug)+'/'});}}catch{}}routeItems=P.filter(x=>x.kind==='sentiero');renderIndex();setStatus(`${routeItems.length} tracciati caricati dal catalogo`);showLoading('',false);if(routeItems.length&&state.cat==='sentiero'){toast(routeItems.length+' percorsi reali disponibili: seleziona un sentiero');}
}catch(e){console.info('Route catalog',e);toast('Tracce online non disponibili: puoi caricare un GPX reale');setStatus('Catalogo sentieri non raggiungibile · GPX disponibile');}finally{state.trailLoading=false;showLoading('',false)}}
async function loadCrags(){if(state.cragsLoading||state.cragsLoaded)return;state.cragsLoading=true;try{const r=await fetch(REMOTE+'atlas/climbing-curated-public-v1.json');if(!r.ok)throw Error('HTTP '+r.status);const d=await r.json();if(d.qualityGate!=='G1'||!Array.isArray(d.records))throw Error('Dataset G1 non valido');const sites=d.records.filter(x=>x.kind==='site'&&x.point&&Number.isFinite(x.point.lat)&&Number.isFinite(x.point.lon)).slice(0,250);let n=0;for(const x of sites){if(P.some(y=>y.id==='climb-'+x.id))continue;P.push({id:'climb-'+x.id,name:x.name,kind:'falesia',area:'Falesie censite',lat:x.point.lat,lng:x.point.lon,alt:null,extra:null,slug:x.id,origin:'catalogo falesie G1',href:SITE+'falesie/'});n++}state.cragsLoaded=true;setStatus(n+' falesie G1 caricate');if(state.cat==='falesia')renderIndex();else renderCategories()}catch(e){console.warn('Catalog falesie',e.message);setStatus('Falesie non caricate, catalogo online non disponibile');}finally{state.cragsLoading=false}}
async function loadPublicAtlas(){const btn=$('#loadMoreData');btn.disabled=true;btn.textContent='Caricamento…';let count=0;try{let r=await fetch(REMOTE+'alpine-places.json');if(!r.ok)throw Error('HTTP '+r.status);const d=await r.json();if(!Array.isArray(d.places))throw Error('Dataset non valido');const ids=new Set(P.map(x=>x.slug));for(const q of d.places){if(!['rifugio','bivacco','borgo'].includes(q.kind)||!Number.isFinite(q.lat)||!Number.isFinite(q.lng)||ids.has(q.slug))continue;const kind=q.kind==='borgo'?'paese':q.kind;const canonicalSlug=kind==='rifugio'||kind==='bivacco'? q.name.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,73).replace(/-+$/,'')+'-'+q.slug:q.slug;const p={id:'atlas-'+q.slug,name:q.name,kind,area:'Catalogo pubblico',lat:q.lat,lng:q.lng,alt:q.elevationM??null,extra:q.capacity??null,slug:q.slug,origin:'catalogo OSM',href:SITE+(kind==='rifugio'?'rifugi/':kind==='bivacco'?'bivacchi/':'borghi/')+canonicalSlug+'/'};P.push(p);ids.add(q.slug);count++}state.fullLoaded=true;$('#loadDataStatus').textContent=`${fmt(count)} luoghi aggiunti, senza inventare coordinate.`;setStatus(`${fmt(count)} record importati dal catalogo`);renderIndex();renderAreaCards();renderFeatured();toast(`${fmt(count)} luoghi aggiunti alla demo`)}catch(e){$('#loadDataStatus').textContent='Non raggiungibile via rete/CORS: restano i dati reali incorporati.';toast('Catalogo esterno non raggiungibile');console.warn(e)}finally{btn.disabled=false;btn.innerHTML='Aggiorna catalogo ↗'}}
function attachUI(){
 $('#logoHome').onclick=$('#mobileHome').onclick=()=>{showView('home');frameDailyFocus(true)};
 $('#navHome').onclick=()=>{showView('home');frameDailyFocus(true)};
 $('#navExplore').onclick=$('#homeToAtlas').onclick=()=>{state.cat='rifugio';showView('index');frameCurrentIndex()};
 $('#navTrails').onclick=()=>setCategory('sentiero');
 $('#navInfo').onclick=()=>$('#aboutDialog').showModal();$('#closeDialog').onclick=$('#aboutOkay').onclick=()=>$('#aboutDialog').close();
 $('#backToIndex').onclick=()=>{if(state.detailFromHome){showView('home');frameDailyFocus(true)}else{showView('index');frameCurrentIndex()}};
 $('#searchInput').oninput=e=>{state.query=e.target.value;renderIndex()};$('#hasElevation').onchange=e=>{state.filterElevation=e.target.checked;renderIndex()};$('#hasCapacity').onchange=e=>{state.filterCapacity=e.target.checked;renderIndex()};$('#sortSelect').onchange=e=>{state.sort=e.target.value;renderIndex()};
 $('#clearFilters').onclick=()=>{state.query='';$('#searchInput').value='';state.filterElevation=state.filterCapacity=false;$('#hasElevation').checked=$('#hasCapacity').checked=false;state.sort='smart';$('#sortSelect').value='smart';renderIndex()};
 $('#loadMoreData').onclick=loadPublicAtlas;$('#detailSave').onclick=toggleDetailFavorite;
 $('#detailMapFocus').onclick=()=>{focusCurrent(true);if(innerWidth<=730)toggleExpanded(true)};
 $$('[data-detailtab]').forEach(x=>x.onclick=()=>{state.tab=x.dataset.detailtab;renderDetail()});
 $('#routeCameraBtn').onclick=()=>orientRoute(current(),true);$('#routePlayBtn').onclick=animateRoute;
 $('#loadTrailBtn').onclick=()=>{if(state.cat==='sentiero'||state.view==='detail'&&current()?.kind==='sentiero')$('#gpxFile').click();else{state.cat='sentiero';showView('index');loadRealTrail()}};
 $('#gpxFile').onchange=async e=>{const file=e.target.files?.[0];if(!file)return;try{addRoute({name:file.name.replace(/\.gpx$/i,''),coordinates:readGPX(await file.text())},'GPX importato localmente')}catch(err){toast(err.message)}e.target.value=''};
 $('#btn3D').onclick=()=>setMode(true);$('#btn2D').onclick=()=>setMode(false);$('#btnBase').onclick=()=>{state.base=state.base==='satellite'?'topo':'satellite';setBasemap(state.base)};
 $('#btnNorth').onclick=()=>state.map?.easeTo({bearing:0,duration:duration(650)});
 $('#btnFit').onclick=()=>state.view==='home'?frameDailyFocus(true):state.view==='index'?frameCurrentIndex():focusCurrent(true);
 $('#wxRefresh').onclick=()=>fetchWeather(true);$('#homeReframe').onclick=()=>frameDailyFocus(true);
 $('#mobileMapToggle').onclick=()=>toggleExpanded(!$('#app').classList.contains('mapExpanded'));
 $('#openExplore').onclick=$('#mobileExplore').onclick=openMega;$('#closeExplore').onclick=closeMega;
 $$('[data-mega-cat]').forEach(x=>x.onclick=()=>{const k=x.dataset.megaCat;closeMega();setCategory(k);frameCurrentIndex()});
 $('#megaToday').onclick=()=>{closeMega();showView('home');frameDailyFocus(true)};
 $('#exploreOverlay').addEventListener('click',e=>{if(e.target.id==='exploreOverlay')closeMega()});
 window.addEventListener('keydown',e=>{if(e.key==='Escape'){if(!$('#exploreOverlay').hidden){closeMega();return}$('#app').classList.remove('mapExpanded');if($('#aboutDialog').open)$('#aboutDialog').close();stopRouteAnimation()}});
}
function toggleExpanded(yes){$('#app').classList.toggle('mapExpanded',yes);$('#mobileMapToggle').textContent=yes?'Elenco ↓':'Mappa ↗';setTimeout(()=>state.map?.resize(),360)}
async function boot(){
 attachUI();
 try{const r=await fetch('data.json');if(!r.ok)throw Error('data.json mancante');const d=await r.json();P=d.points;state.selected=P.some(x=>x.id==='locatelli')?'locatelli':P[0]?.id;renderCategories();setStatus(`${P.length} elementi reali · Cima Becco`)}catch(e){console.error('Data load',e);setStatus('Errore dati della demo');$('#fallbackReason').textContent='Dataset locale mancante. Avvia il server HTTP nella cartella estratta.'}
 setFallbackFocus();renderFeatured();if(state.selected)setHomeActive(state.selected);
 // Reuse live home-editorial-v1.json from the current product. Do NOT replace its deterministic rotation.
 void loadDailyFocus();
 initMap();
 setInterval(()=>{if(state.view==='home'&&state.mapReady)fetchWeather()},10*60*1000);
}

async function loadFocusTrack(route){
 state.homeRouteCoordinates=null;
 if(!route?.slug)return;
 try{
  const r=await fetch(REMOTE+'routes-manifest.json');if(!r.ok)return;const man=await r.json();
  const tileId=man.lookup?.[route.slug];const tile=man.tiles?.find(x=>x.id===tileId);if(!tile)return;
  for(const path of (tile.files||[]).slice(0,8)){
   const res=await fetch(REMOTE+path);if(!res.ok)continue;
   const doc=await res.json();const selected=(doc.routes||[]).find(x=>x.slug===route.slug&&Array.isArray(x.coordinates)&&x.coordinates.length>2);
   if(!selected)continue;
   if(route.slug!==state.homeFocus?.route?.slug)return;
   state.homeRouteCoordinates=selected.coordinates;
   if(state.view==='home')showTrack();
   return;
  }
 }catch(e){console.info('Focus GPX not available',e.message)}
}
function openMega(){const e=$('#exploreOverlay');e.hidden=false;document.body.style.overflow='hidden';$('#closeExplore').focus();}
function closeMega(){const e=$('#exploreOverlay');e.hidden=true;document.body.style.overflow='';$('#openExplore').focus();}
function gradeClass(value){const s=String(value||'').trim().toUpperCase();if(/^A/.test(s))return 'grade-easy';if(/^B/.test(s))return 'grade-mid';if(/^C/.test(s))return 'grade-hard';if(/^D|^E|^F/.test(s))return 'grade-extreme';return 'grade-neutral'}
function makeSiteHref(path){if(!path)return null;return /^https?:\/\//i.test(path)?path:SITE.replace(/\/$/,'')+'/'+String(path).replace(/^\//,'')}
function romeDay(date=new Date()){
 const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Rome',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
 const at=k=>parts.find(p=>p.type===k)?.value||'01',year=+at('year'),month=+at('month'),day=+at('day');
 return{key:`${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`,ordinal:Math.floor(Date.UTC(year,month-1,day)/86400000),label:new Intl.DateTimeFormat('it-IT',{timeZone:'Europe/Rome',day:'numeric',month:'long',year:'numeric'}).format(date)};
}
function setFallbackFocus(){
 const ids=P.filter(x=>x.area==='Tre Cime'&&['rifugio','bivacco','cima','ferrata'].includes(x.kind)).slice(0,5).map(x=>x.id);
 state.homeFocusIds=new Set(ids);state.area='Tre Cime';state.homeRouteCoordinates=null;
 state.homeFocus={key:'demo-tre-cime',title:'Tre Cime di Lavaredo',location:'Dolomiti di Sesto',center:{lat:46.625,lng:12.311},route:null,town:null,refuge:null};
 $('#homeTerritoryTitle').textContent='Tre Cime di Lavaredo.';
 $('#homeTerritoryLead').textContent='Il territorio è un intreccio di luoghi. Rifugi, cime e riferimenti sulla stessa mappa.';
 $('#homeDateLabel').textContent='TERRITORIO CAMPIONE / DEMO';
 $('#homeFocusMode').textContent='Campione geografico; in attesa del feed del giorno';
}
function focusItemToPoint(place,kind,area){
 if(!place||!Number.isFinite(place.lat)||!Number.isFinite(place.lng)||!place.href)return null;
 const id='focus-'+kind+'-'+place.id;let existing=P.find(x=>x.id===id||x.slug===place.slug&&x.kind===kind);
 if(existing){existing.area=area;existing.cover=place.cover;return existing;}
 const p={id,name:place.name,kind,area,lat:place.lat,lng:place.lng,alt:place.elevationM,slug:place.slug,extra:null,origin:'feed editoriale G2',href:makeSiteHref(place.href),cover:place.cover,focus:true};P.push(p);return p;
}
async function loadDailyFocus(){
 const urls=['home-focus-feed.json',SITE+'data/home-editorial-v1.json',REMOTE+'home-editorial-v1.json'];
 let feed=null;
 for(const url of urls){try{const ctrl=new AbortController();const timeout=setTimeout(()=>ctrl.abort(),7500);const r=await fetch(url,{signal:ctrl.signal,cache:'no-store'});clearTimeout(timeout);if(!r.ok)continue;const candidate=await r.json();if(candidate?.schemaVersion==='1.0'&&candidate?.policy==='published-source-only'&&Array.isArray(candidate.territories)&&candidate.territories.length&&candidate.discovery){feed=candidate;break;}}catch(e){console.info('Focus feed unavailable',e.message)}}
 if(!feed){$('#homeFocusMode').textContent='Feed del giorno non raggiungibile dalla demo · visibile un campione reale';return}
 const possible=feed.territories.filter(t=>t.town?.href&&t.refuge?.href&&t.route?.href&&t.route?.slug);
 if(!possible.length)return;
 const today=romeDay(),focus=possible[((today.ordinal%possible.length)+possible.length)%possible.length];
 const area=focus.title;const selections=[[focus.town,'paese'],[focus.refuge,'rifugio'],[focus.bivacco,'bivacco'],[focus.summit,'cima']];
 const selected=selections.map(([entry,k])=>focusItemToPoint(entry,k,area)).filter(Boolean);
 if(!selected.length)return;
 state.homeFocus=focus;state.homeFocusVerified=true;void loadFocusTrack(focus.route);state.homeFocusIds=new Set(selected.map(x=>x.id));state.selected=selected.find(x=>x.kind==='rifugio')?.id||selected[0].id;state.area=area;
 $('#homeDateLabel').textContent='IL TERRITORIO DEL '+today.label.toUpperCase();
 $('#homeTerritoryTitle').textContent=focus.title.replace(/\.+$/,'')+'.';
 $('#homeTerritoryLead').textContent=focus.location?focus.location+'. Un itinerario e i suoi luoghi: tutto sullo stesso territorio.':'Un itinerario e i suoi luoghi: tutto sullo stesso territorio.';
 $('#homeFocusMode').textContent='Focus editoriale di Cima Becco · selezione reale del giorno';
 renderFeatured();setHomeActive(state.selected);renderCategories();
 if(state.mapReady&&state.view==='home'){frameDailyFocus(true);applyFiltersMap()}
 else if(!state.mapReady){/* Intro uses focusCameraTarget at map load */}
}
function focusCameraTarget(){
 const focus=state.homeFocus;
 const points=P.filter(x=>state.homeFocusIds.has(x.id));
 const ctr=focus?.center?[focus.center.lng,focus.center.lat]:[12.311,46.625];
 let max=0;for(const p of points)max=Math.max(max,haversine(ctr,[p.lng,p.lat]));
 const zoom=max>17000?10.3:max>10000?10.85:max>5500?11.2:max>2500?11.8:12.4;
 return{center:ctr,zoom,pitch:61,bearing:focus?.key?.includes('sella')?-26:-22};
}
function frameDailyFocus(animate=true){if(!state.mapReady)return;const a=focusCameraTarget(),m=state.map;
 state.mode3d=true;updateModeButtons();try{m.setTerrain({source:'cb-terrain',exaggeration:initial.home})}catch{}
 m.flyTo({center:a.center,zoom:a.zoom,pitch:a.pitch,bearing:chooseVisibleBearing({lng:a.center[0],lat:a.center[1]},a.bearing),duration:animate?duration(2650):0,speed:.64,curve:1.33,essential:true});
 refreshFocusMarkers();
}
function frameCurrentIndex(){const m=state.map;if(!state.mapReady||state.view!=='index')return;
 const points=ordered(P.filter(x=>x.kind===state.cat));if(!points.length){m.easeTo({pitch:0,bearing:0,duration:duration(900)});return}
 // Prefer geographic context near editorial focus to prevent a world-wide bounds jump.
 const c=state.homeFocus?.center||{lng:12.311,lat:46.625};
 const local=points.filter(p=>haversine([c.lng,c.lat],[p.lng,p.lat])<70000).slice(0,75);
 const chosen=local.length?local:points.slice(0,40);
 if(chosen.length===1){m.easeTo({center:[chosen[0].lng,chosen[0].lat],zoom:11.7,pitch:0,bearing:0,duration:duration(900)});return}
 const bounds=chosen.reduce((b,p)=>{b[0][0]=Math.min(b[0][0],p.lng);b[0][1]=Math.min(b[0][1],p.lat);b[1][0]=Math.max(b[1][0],p.lng);b[1][1]=Math.max(b[1][1],p.lat);return b},[[180,90],[-180,-90]]);
 try{m.fitBounds(bounds,{padding:{top:85,bottom:85,left:85,right:85},pitch:0,bearing:0,maxZoom:12.1,duration:duration(1050)})}catch{}
}
function refreshFocusMarkers(){
 const m=state.map;if(!m||!state.mapReady)return;
 for(const marker of state.focusMarkers)try{marker.remove()}catch{}state.focusMarkers=[];
 if(state.view!=='home')return;
 for(const p of P.filter(x=>state.homeFocusIds.has(x.id)).slice(0,9)){
  const el=document.createElement('button');el.className='focusPin'+(state.selected===p.id?' isSelected':'');el.type='button';el.setAttribute('aria-label',`Seleziona ${p.name}`);
  el.innerHTML=`<span class="focusPinInner"><i>${esc(glyph[p.kind]||'◌')}</i>${esc(p.kind==='cima'?'CIMA':p.kind==='rifugio'?'RIFUGIO':p.kind==='bivacco'?'BIVACCO':p.kind==='paese'?'PAESE':'PUNTO')}</span>`;
  el.addEventListener('click',e=>{e.stopPropagation();selectPoint(p.id,false)});
  const marker=new mapboxgl.Marker({element:el,anchor:'bottom',offset:[0,-14],occludedOpacity:1}).setLngLat([p.lng,p.lat]);
  if(typeof marker.setAltitude==='function')try{marker.setAltitude(30)}catch{}
  marker.addTo(m);marker.__cbId=p.id;state.focusMarkers.push(marker);
 }
 syncFocusPinScale();updateFocusOcclusion();
}
function syncFocusPinScale(){const z=state.map?.getZoom()??11;const scale=Math.min(1.48,Math.max(.82,.83+(z-10)*.13));for(const mrk of state.focusMarkers){const el=mrk.getElement().querySelector('.focusPinInner');if(el)el.style.transform=`translateY(-3px) scale(${scale.toFixed(3)})`}}
function updateFocusOcclusion(){if(state.view!=='home'||!state.map?.queryTerrainElevation)return;
 const c=state.map.getCenter(),angle=state.map.getBearing();for(const mrk of state.focusMarkers){const p=P.find(x=>x.id===mrk.__cbId);if(!p)continue;
 const score=visibilityScore(p,angle);mrk.getElement().classList.toggle('isOccluded',score<-75)}
}
function chooseVisibleBearing(point,preferred=0){const m=state.map;if(!m?.queryTerrainElevation)return preferred;
 // A coarse DEM sight-line check (not a guarantee): prefer angles with fewer ridges between camera and focus.
 const options=[preferred,preferred+35,preferred-35,preferred+70,preferred-70,preferred+110,preferred-110];let best=preferred,score=-Infinity;
 for(const option of options){const s=visibilityScore(point,option);if(s>score){score=s;best=option}}
 return ((best+540)%360)-180;
}
function visibilityScore(p,bearing){const m=state.map;if(!m?.queryTerrainElevation)return 0;
 const rd=bearing*Math.PI/180,dist=6000,cos=Math.max(.35,Math.cos(p.lat*Math.PI/180));
 const a={lng:p.lng-Math.sin(rd)*dist/(111000*cos),lat:p.lat-Math.cos(rd)*dist/111000};
 const h0=m.queryTerrainElevation([a.lng,a.lat],{exaggerated:false}),h1=m.queryTerrainElevation([p.lng,p.lat],{exaggerated:false});
 if(!Number.isFinite(h0)||!Number.isFinite(h1))return 0;
 const start=h0+1250,end=h1+36;let deficit=0;
 for(let i=1;i<13;i++){const t=i/13;const lng=a.lng+(p.lng-a.lng)*t,lat=a.lat+(p.lat-a.lat)*t;const ground=m.queryTerrainElevation([lng,lat],{exaggerated:false});if(!Number.isFinite(ground))continue;const eye=start+(end-start)*t;deficit+=Math.max(0,ground-eye)}
 return -deficit;
}
function showFocusPopup(p){const m=state.map;if(!m?.isStyleLoaded()||state.view!=='home')return;
 if(state.focusPopup)state.focusPopup.remove();
 const popup=new mapboxgl.Popup({closeButton:true,closeOnMove:false,offset:34,maxWidth:'295px'}).setLngLat([p.lng,p.lat]).setHTML(`<div class="focusPopup"><small>${esc(prettyKind(p.kind).toUpperCase())} · ${esc(numberInfo(p))}</small><strong>${esc(p.name)}</strong><p>${esc(p.kind==='ferrata'?'Punto di riferimento, non attacco':p.area)}</p><a href="#" id="focusPopupOpen">Apri scheda ↗</a></div>`).addTo(m);
 popup.getElement()?.querySelector('#focusPopupOpen')?.addEventListener('click',e=>{e.preventDefault();popup.remove();openDetail(p.id)});
 state.focusPopup=popup;
}

document.addEventListener('DOMContentLoaded',boot);
})();
