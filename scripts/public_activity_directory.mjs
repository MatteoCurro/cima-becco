/** Public directories: reuse rendered route URLs; never create a second identity. */
import {existsSync} from 'node:fs';
import {join} from 'node:path';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeUrl=url=>typeof url==='string'&&/^https:\/\/[^\s@"<>]+$/.test(url);
const safeSlug=s=>typeof s==='string'&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s);
const distance=n=>Number.isFinite(n)&&n>0?(n/1000).toLocaleString('it-IT',{maximumFractionDigits:1})+' km':'';
const gain=n=>Number.isFinite(n)&&n>0?'D+ '+Math.round(n).toLocaleString('it-IT')+' m':'';
const normalize=s=>String(s??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
export const directories=[['itinerari','Itinerari'],['sci-alpinismo','Scialpinismo'],['vie-alpinistiche','Vie alpinistiche'],['alpinisti','Alpinisti']];
export const directoryNav=(site,selected)=>'<nav class="cima-directory-nav" aria-label="Categorie atlante">'+directories.map(([path,label])=>'<a '+(selected===path?'aria-current="page" ':'')+'href="'+esc(site+'/'+path+'/')+'">'+esc(label)+'</a>').join('')+'<a href="'+esc(site+'/#routes')+'">Rete sentieri</a></nav>';
function controls(items,metric=false){
 return '<div class="cima-directory-controls"><label> Cerca <input type="search" data-cb-query placeholder="Cerca per nome o località" autocomplete="off"></label>'+(metric?'<label>Ordina <select data-cb-sort><option value="name">Nome</option><option value="distance">Distanza crescente</option><option value="gain">Dislivello crescente</option></select></label>':'')+'<p data-cb-count aria-live="polite">'+items.length+' risultati</p></div>';
}
export function activityRows(kind,c2c,legacy,dist){
 const prefix=kind==='ski_tour'?'sci-alpinismo':kind==='alpine_route'?'vie-alpinistiche':'itinerari';
 const rows=[],seen=new Set(),geom=new Set();
 const fp=points=>{
  if(!Array.isArray(points)||points.length<2)return '';
  const array=points.map(p=>p.slice(0,2).map(n=>Number(n).toFixed(5)).join(','));
  const a=array.join(';'),b=array.slice().reverse().join(';');return a<b?a:b;
 };
 const add=(r,shape)=>{
  if(seen.has(r.path)||!existsSync(join(dist,r.path.slice(1),'index.html')))return;
  const fingerprint=fp(shape);
  if(fingerprint&&geom.has(fingerprint))return;
  if(fingerprint)geom.add(fingerprint);
  seen.add(r.path);rows.push(r);
 };
 let held=0;
 for(const r of c2c.filter(r=>r.kind===kind)){
  if(kind==='itinerary'&&/\b(mountain\s?bike|mtb|bicicletta|vtt|velo\s?tout\s?terrain)\b/i.test(normalize(r.name))){held++;continue;}
  add({name:r.name,path:'/'+prefix+'/'+r.slug+'/',source:'Camptocamp',distance:r.geometryFacts?.distanceM,gain:r.geometryFacts?.elevationAvailable?r.geometryFacts.gainM:null,difficulty:r.reported?.hiking_rating??r.reported?.ski_rating??r.reported?.global_rating??'',kind},r.segments?.length===1?r.segments[0]:null);
 }
 if(kind==='itinerary')for(const r of legacy){
  if(!safeSlug(r.slug)||r.activity!=='hike'||r.source!=='curated'||!Array.isArray(r.coordinates)||r.coordinates.length<2)continue;
  const memo=/^memo-anpi-[1-9]\d*$/.test(r.slug)&&r.licence==='MEMO – ANPI · CC BY 4.0';
  const rpe=/^rpe-piemonte-[a-z0-9]{2,13}$/.test(r.slug)&&r.licence==='Regione Piemonte · CC BY 4.0'&&r.loop===true;
  const proposed=r.proposalKind==='closed-loop'&&r.loop===true&&typeof r.proposalStart?.label==='string'&&safeUrl(r.proposalStart?.source)&&Array.isArray(r.proposalLegs)&&r.proposalLegs.length>=2;
  if(!memo&&!rpe&&!proposed)continue;
  add({name:r.name,path:'/route/'+r.slug+'/',source:proposed?'Anello proposto · partenza documentata':memo?'MEMO / ANPI':'Regione Piemonte',distance:r.distanceM,gain:r.elevationAvailable?r.gainM:null,difficulty:r.caiDifficulty??'',kind:proposed?'proposed':'documented',start:proposed?r.proposalStart.label:null},r.coordinates);
 }
 return {rows:rows.sort((a,b)=>a.name.localeCompare(b.name,'it')),held};
}
function routeCard(r,site){
 const info=[distance(r.distance),gain(r.gain),r.difficulty].filter(Boolean).map(esc).join(' · ');
 return '<li class="cima-directory-card" data-cb-row data-name="'+esc(r.name)+'" data-distance="'+esc(Number.isFinite(r.distance)?r.distance:'')+'" data-gain="'+esc(Number.isFinite(r.gain)?r.gain:'')+'"><a href="'+esc(site+r.path)+'"><h2>'+esc(r.name)+'</h2></a><p class="cima-directory-metrics">'+info+'</p><p class="cima-directory-source">'+esc(r.source)+(r.start?' · Partenza: '+esc(r.start):'')+'</p></li>';
}
export function renderRouteDirectory({kind,rows,site,page,crumbs}){
 const prefix=kind==='ski_tour'?'sci-alpinismo':kind==='alpine_route'?'vie-alpinistiche':'itinerari',title=directories.find(([p])=>p===prefix)[1];
 const description=kind==='itinerary'?'Escursioni documentate con traccia, distinte dalla rete dei singoli sentieri.':'Percorsi documentati con dati tecnici e GPX originali convertiti.';
 page({path:prefix+'/',title:title+' | Cima Becco',description,noindex:true,staticOnly:true,jsonLd:{'@context':'https://schema.org','@type':'CollectionPage',name:title,url:site+'/'+prefix+'/'},
  body:crumbs([[title]])+directoryNav(site,prefix)+'<div class="cima-directory" data-cb-directory><h1>'+esc(title)+'</h1><p class="sub">'+esc(description)+' Le condizioni, gli accessi e la percorribilità attuale devono essere verificati.</p>'+controls(rows,true)+'<ul class="cima-directory-list" data-cb-list>'+rows.map(r=>routeCard(r,site)).join('')+'</ul><p data-cb-empty hidden>Nessun risultato corrisponde alla ricerca.</p></div><script src="../assets/cb-directory-v1.js" defer></script>'});
}
const roles=new Set(['alpinista','scialpinista','arrampicatore','guida alpina']);
export function selectPublicMountaineers(people){
 const seen=new Set(),out=[];
 for(const p of people){
  if(!/^Q[1-9]\d*$/.test(p.qid??'')||p.id!=='person:'+p.qid||p.quality?.gate!=='G1'||p.editorialStatus!=='linked'||typeof p.name!=='string'||!p.name.trim()||seen.has(p.qid))continue;
  const labels=[...new Set((p.roles??[]).map(r=>r.label).filter(r=>roles.has(r)))];if(!labels.length)continue;
  seen.add(p.qid);out.push({...p,mountaineerRoles:labels});
 }
 return out.sort((a,b)=>a.name.localeCompare(b.name,'it'));
}
function personCard(p){
 const portrait=(p.media??[]).find(m=>m.kind==='photo'&&m.personQid===p.qid&&m.subjectVerified&&m.reuseAllowed&&m.portraitCandidate&&m.author&&m.licence&&[m.url,m.sourceUrl,m.licenceUrl].every(safeUrl));
 const pic=portrait?'<figure class="cima-person-portrait"><img loading="lazy" decoding="async" src="'+esc(portrait.url)+'" alt="'+esc(p.name)+'"><figcaption>'+esc(portrait.author)+' · <a href="'+esc(portrait.licenceUrl)+'">'+esc(portrait.licence)+'</a> · <a href="'+esc(portrait.sourceUrl)+'">Fonte</a></figcaption></figure>':'';
 const desc=typeof p.description==='string'&&p.descriptionLicence==='CC0'?'<p>'+esc(p.description)+'</p>':'';
 const links=[['Wikidata',p.wikidataUrl],['Biografia documentata',p.wikipediaUrl]].filter(x=>safeUrl(x[1])).map(([label,url])=>'<a href="'+esc(url)+'">'+label+'</a>').join(' · ');
 const relation=(p.relations??[]).filter(r=>r.verified&&r.target?.name&&typeof r.target.name==='string').map(r=>esc(r.target.name)).filter((v,i,a)=>a.indexOf(v)===i);
 // A previously published excerpt is reused only with an explicit attributed licence.
 const bio=(p.textSources??[]).find(x=>x.text===p.biography&&safeUrl(x.sourceUrl)&&x.author&&/^CC BY(?:-SA)? [34]\.0$/.test(x.licence??''));
 return '<li class="cima-directory-card" data-cb-row data-name="'+esc(p.name+' '+p.mountaineerRoles.join(' ')+' '+relation.join(' '))+'" id="wikidata-'+p.qid.toLowerCase()+'">'+pic+'<h2>'+esc(p.name)+'</h2><p class="cima-directory-metrics">'+esc(p.mountaineerRoles.join(' · '))+'</p>'+desc+(relation.length?'<p class="cima-directory-source">Luoghi documentati: '+relation.join(', ')+'</p>':'')+(bio?'<details><summary>Biografia</summary><p>'+esc(bio.text)+'</p><small>'+esc(bio.author)+' · '+esc(bio.licence)+' · <a href="'+esc(bio.sourceUrl)+'">Fonte</a></small></details>':'')+'<p>'+links+'</p></li>';
}
export function renderMountaineerDirectory({people,site,page,crumbs}){
 const rows=selectPublicMountaineers(people);
 page({path:'alpinisti/',title:'Alpinisti | Cima Becco',description:'Alpinisti, guide alpine, arrampicatori e scialpinisti già documentati nell’atlante.',noindex:true,staticOnly:true,jsonLd:{'@context':'https://schema.org','@type':'CollectionPage',name:'Alpinisti',url:site+'/alpinisti/'},body:crumbs([['Alpinisti']])+directoryNav(site,'alpinisti')+'<div class="cima-directory" data-cb-directory><h1>Alpinisti</h1><p class="sub">Persone con identità e ruoli documentati. Le ascensioni storiche saranno collegate dopo la riconciliazione delle fonti.</p>'+controls(rows)+'<ul class="cima-directory-list" data-cb-list>'+rows.map(personCard).join('')+'</ul><p data-cb-empty hidden>Nessun risultato corrisponde alla ricerca.</p></div><script src="../assets/cb-directory-v1.js" defer></script>'});
 return rows.length;
}
