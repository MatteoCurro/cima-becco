import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AtlasShell, IndexTemplate, IndexResultRow, DossierTemplate, V1Brand, V1Categories, V1FloatingNavigation, type DossierSection } from '../cimabecco-v1';
import { DossierPageShell } from '../cimabecco-v1/DossierPageShell';
import { AlpineAtlasMap, type NaturalMapPoint } from './AlpineAtlasMap';
import { DetailFacts, DetailMetrics } from './DetailPrimitives';
import { homeHref } from '../lib/navigation';

type Category='alpinisti'|'prime-ascensioni'|'vie-alpinistiche';
type Point={id:string;name:string;lat:number;lng:number;kind:string};
type Ref={sourceUrl?:string|null;url?:string|null;licence?:string|null;author?:string|null;provider?:string|null;language?:string|null;evidenceId?:string|null};
type Relation={atlasId:string;type:string;status:string;sourceUrl?:string|null;distanceKm?:number|null;target?:{id?:string;name?:string|null;kind?:string|null;slug?:string|null;href?:string|null;point?:{lat:number;lng:number}}};
type Photo={url:string;sourceUrl:string;author:string;licence:string;kind:string;subject:string;caption:string};
type Metric={label:string;value:string};
type SourceDescription={text:string;language:string;summary?:string;gear?:string;remarks?:string;sourceUrl?:string;licence?:string;version?:number|string;localeVersion?:number|string};
type Base={showcaseReady?:boolean;image?:Photo|null;context?:string;catalogReady?:boolean;score?:number;metrics?:Metric[];descriptionSummary?:string;descriptionLanguage?:string;id:string;name:string;file?:string;points:Point[];aliases?:string[];status?:string;eventCount?:number;hasBiography?:boolean};
type AtlasTarget={id?:string;name?:string|null;kind?:string|null;href?:string|null;point?:{lat:number;lng:number};external?:boolean;sourceUrl?:string};
type FeaturedEvent=Pick<Historic,'id'|'name'|'type'|'date'|'status'>;
type MountainCard={point:Point;count:number;href?:string|null;image?:Photo|null;events?:FeaturedEvent[]};
type FeaturedRoute={id:string;name:string;context?:string;image?:Photo|null;metrics?:Metric[];descriptionSummary?:string;events?:FeaturedEvent[]};
type AssociatedPerson={id:string;name:string;image?:Photo|null;eventCount:number;eventIds:string[]};
type Person=Base&{birthPlace?:AtlasTarget|null;mountainCount?:number;routeCount?:number;relatedPersonCount?:number;featuredRoutes?:FeaturedRoute[];associatedPeople?:AssociatedPerson[];qid?:string|null;birthDate?:string|null;deathDate?:string|null;description?:string|null;descriptionSourceUrl?:string|null;biography?:string|null;biographySources?:Ref[];events?:Historic[];atlasRelations?:Relation[];identityCandidates?:{personId?:string|null;status:string}[];sourceIds?:{scheme:string;value:string}[];photoReferenceCount?:number;documentaryPhotos?:Photo[];activityPlaces?:MountainCard[]};
type Historic=Base&{subjectId:string;subjectKind:string;type:string;date?:string|null;dateEnd?:string|null;precision?:string;personCount:number;personReferences?:{personId?:string|null;name:string;role:string;mentionId?:string}[];participants?:{personId:string;name:string;role:string;status:string;evidence:Ref}[];mentions?:{id:string;name:string;personId?:string|null;status:string;evidence:Ref}[];sources?:Ref[];atlasRelations?:Relation[]};
type Route=Base&{sourceDescription?:SourceDescription|null;sourceHistory?:SourceDescription|null;events?:Historic[];facts?:Record<string,{value:unknown;unit?:string|null;sourceUrl?:string|null;licence?:string|null}[]>;related?:{id:string;name:string;kind:string;type:string;sourceUrl?:string|null}[];atlasRelations?:Relation[];sourceIds?:{scheme:string;value:string}[]};
type Index={publicationAllowed:false;people:Person[];events:Historic[];routes:Route[]};
type Item=Person|Historic|Route;
const ROOT=import.meta.env.BASE_URL+'data/alpinism-preview/';
const labels:Record<string,string>={first_route:'Apertura di via',route_opening:'Apertura di via',first_summit:'Prima ascensione della cima',first_recorded_summit_ascent_candidate:'Prima ascensione documentata',first_ascent_unspecified:'Prima ascensione da classificare',recorded_ascent_earlier_possible:'Ascensione documentata',first_winter:'Prima invernale',first_free:'Prima in libera',first_solo:'Prima solitaria',first_female:'Prima femminile',first_night:'Prima notturna',ascent:'Ascensione',first_recorded_climb_style_review:'Prima salita di arrampicata'};
const categoryTitles:Record<Category,string>={'alpinisti':'ALPINISTI.','prime-ascensioni':'PRIME ASCENSIONI.','vie-alpinistiche':'VIE ALPINISTICHE.'};
const catLabel:Record<Category,string>={'alpinisti':'Alpinisti','prime-ascensioni':'Prime ascensioni','vie-alpinistiche':'Vie alpinistiche'};
const catDesc:Record<Category,string>={'alpinisti':'Persone, guide e protagonisti della storia della montagna.','prime-ascensioni':'Cronologie storiche e fonti delle ascensioni.','vie-alpinistiche':'Itinerari, dati tecnici e storia delle aperture.'};
const fieldLabels:Record<string,string>={activities:'Attività',global_rating:'Difficoltà complessiva',rock_free_rating:'Grado in libera',rock_required_rating:'Grado obbligatorio',aid_rating:'Artificiale',ice_rating:'Ghiaccio',mixed_rating:'Misto',engagement_rating:'Impegno',equipment_rating:'Attrezzatura',elevation_min:'Quota minima',elevation_max:'Quota massima',height_diff_up:'Dislivello positivo',height_diff_down:'Dislivello negativo',height_diff_difficulties:'Dislivello difficoltà',difficulties_height:'Altezza difficoltà',route_length:'Lunghezza',orientations:'Esposizione',rock_types:'Roccia',durations:'Durata dichiarata',configuration:'Configurazione',route_types:'Tipo di via'};
const roleLabel=(r:string)=>r==='participant_candidate'?'Partecipazione candidata':r==='name_mention_candidate'?'Menzione nella fonte':r==='explicit_actor_candidate'?'Attribuzione candidata':r==='identity_projected_candidate'?'Identità da riconciliare':'Riferimento storico da verificare';
const eventLabel=(r:Historic)=>labels[r.type]||'Evento storico';
const normalize=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('it-IT');
function href(c:Category,id?:string){return homeHref(c+(id?'/'+encodeURIComponent(id):''));}
function state(){const [cat,id]=window.location.hash.slice(1).split('/');let selected:string|undefined;try{selected=id?decodeURIComponent(id):undefined;}catch{selected=undefined;}return {category:(cat in categoryTitles?cat:'alpinisti') as Category,id:selected};}
async function json<T>(file:string,signal?:AbortSignal):Promise<T>{const r=await fetch(ROOT+file,{signal});if(!r.ok)throw Error('Archivio non disponibile');return r.json() as Promise<T>;}
function sourceLink(r:Ref){const url=r.sourceUrl||r.url;if(!url)return null;return <a href={url} target="_blank" rel="noreferrer">{r.provider||'Fonte'}{r.licence?' · '+r.licence:''}{r.author?' · '+r.author:''}</a>;}
function life(p:Person){return [p.birthDate,p.deathDate].filter(Boolean).join(' – ');}
function isEvent(i:Item):i is Historic{return 'subjectId' in i;}
function candidateLabel(i:Item){return i.status==='priority_editorial_preview'?'Profilo documentato · da validare':'Archivio storico · attribuzioni da verificare';}
function imageUrl(p:Photo){return p.url.startsWith('media/')?ROOT+p.url:p.url;}
function PhotoVisual({photo}:{photo:Photo}){const [broken,setBroken]=useState(false);return broken?<span>Fotografia non disponibile</span>:<img src={imageUrl(photo)} alt={photo.kind==='territory'?'Contesto: '+photo.subject:'Immagine documentaria: '+photo.subject} loading="lazy" decoding="async" onError={()=>setBroken(true)}/>;}
function PhotoCredit({photo}:{photo:Photo}){return <small>{photo.kind==='territory'?'Contesto della montagna, non foto della via. ':'Immagine documentaria, non ritratto validato. '}<a href={photo.sourceUrl} target="_blank" rel="noreferrer">{photo.author} · {photo.licence}</a></small>;}
function Links({items}:{items:Relation[]}){return <ul>{items.map((r,i)=><li key={r.atlasId+'-'+i}>{r.target?.href?<a href={r.target.href} target="_blank" rel="noreferrer"><strong>{r.target.name||r.atlasId}</strong></a>:<strong>{r.target?.name||r.atlasId}</strong>} <small> · {r.type==='near'?'Nei dintorni, '+(r.distanceKm??'')+' km in linea d’aria':r.type==='born_in'?'Luogo di nascita candidato':r.type==='namesake_of'?'Intitolazione candidata':r.type==='source_associated_waypoint'?'Località associata dalla fonte':r.type==='associated_peak_candidate'?'Cima associata · da confermare':r.status==='name_only_review'?'Corrispondenza nominale da verificare':'Corrispondenza documentaria da confermare'}</small></li>)}</ul>;}
function Nav({category}:{category:Category}){return <nav className="cb-browse-tabs" aria-label="Storia dell’alpinismo">{(Object.keys(catLabel) as Category[]).map(c=><a key={c} className={category===c?'is-active':''} href={href(c)} aria-current={category===c?'page':undefined}>{catLabel[c]}</a>)}</nav>;}
function MapStage({items,highlight,category,detail=false}:{items:readonly Item[];highlight?:string|null;category:Category;detail?:boolean}){
  const [unavailable,setUnavailable]=useState(false);
  const pts=useMemo(()=>{
    const m=new Map<string,NaturalMapPoint>();
    for(const i of items)for(const p of i.points||[]){if(!Number.isFinite(p.lat)||!Number.isFinite(p.lng))continue;const slug=i.id+'|'+p.id;m.set(slug,{slug,name:p.name,lat:p.lat,lng:p.lng,subtype:p.kind==='route_reference'?'misc':'summit'});}
    return Array.from(m.values());
  },[items]);
  const active=highlight?pts.find(p=>p.slug.startsWith(highlight+'|'))?.slug:null;
  if(!pts.length||unavailable)return <div className="cbv1-cai__stage"><span className="cbv1-cai__stage-eyebrow">ATLANTE / STORIA</span><strong>{catLabel[category].toLocaleUpperCase('it-IT')}</strong><p>{unavailable?'Mappa non disponibile su questo dispositivo.':'Nessuna posizione documentata per questa selezione.'}</p><p>Le identità e le fonti storiche rimangono consultabili nell’elenco.</p></div>;
  return <div className="cbv1-explore__map"><AlpineAtlasMap places={[]} kind="borgo" naturalPoints={pts} fitNaturalPoints presentation={detail?'detail':'index'} initialBasemap="topo" pitch={detail?undefined:0} height="100%" highlightedNaturalSlug={active} onWebglUnavailable={()=>setUnavailable(true)} onNaturalSelect={p=>{const i=items.find(r=>p.slug.startsWith(r.id+'|'));if(i&&!detail)window.location.hash=href(category,i.id).split('#')[1];}} caption="Posizioni documentate o punti di riferimento dichiarati: non rappresentano percorsi, accessi o residenze." /></div>;
}
function Sources({refs}:{refs:Ref[]}){return <ul>{refs.map((r,i)=><li key={(r.evidenceId||r.sourceUrl||r.url||'source')+'-'+i}>{sourceLink(r)||'Fonte archiviata · riferimento '+(r.evidenceId||'da verificare')}</li>)}</ul>;}
function EventsList({events}:{events:Historic[]}){return events.length?<ol>{events.map(e=><li key={e.id}><a href={href('prime-ascensioni',e.id)}><strong>{e.date||'Data non determinata'} · {e.name}</strong></a><p>{eventLabel(e)}{e.context?' · '+e.context:''} · attribuzione da verificare</p>{!!e.personReferences?.length&&<p>{e.personReferences.map((r,i)=><span key={(r.personId||r.mentionId||r.name)+'-'+i}>{i?' · ':''}{r.personId?<a href={href('alpinisti',r.personId)}>{r.name}</a>:r.name}{r.role==='unresolved_mention'?' (identità da verificare)':''}</span>)}</p>}</li>)}</ol>:<p>Nessun evento collegato al momento.</p>;}
function EditorialCards({children}:{children:ReactNode}){return <div className="cbv1-dossier__editorial-grid">{children}</div>;}
function EditorialCard({name,link,photo,children}:{name:string;link?:string|null;photo?:Photo|null;children?:ReactNode}){
  return <article className="cbv1-dossier__editorial-card">
    {photo&&<figure><PhotoVisual key={photo.url} photo={photo}/><figcaption><PhotoCredit photo={photo}/></figcaption></figure>}
    <div><h3>{link?<a href={link}>{name}</a>:name}</h3>{children}</div>
  </article>;
}
function MoreCards({items}:{items:readonly ReactNode[]}){
  return <><EditorialCards>{items.slice(0,6)}</EditorialCards>{items.length>6&&<details><summary>Mostra gli altri {items.length-6}</summary><EditorialCards>{items.slice(6)}</EditorialCards></details>}</>;
}
function Detail({category,item,index}:{category:Category;item:Item;index:Index}){
  const sections:DossierSection[]=[];
  let summary:ReactNode;let eyebrow='ARCHIVIO STORICO · ANTEPRIMA';let metrics:ReactNode;
  if(category==='alpinisti'){
    const p=item as Person;eyebrow=['ALPINISTI',life(p)].filter(Boolean).join(' · ');
    summary=<>{p.birthPlace?.name&&<p>{p.birthPlace.href?<a href={p.birthPlace.href}>{p.birthPlace.name}</a>:p.birthPlace.name} · luogo di nascita {p.birthPlace.external?'secondo Wikidata':'da confermare'}{p.birthPlace.external?' · non ancora collegato all’Atlante':''}</p>}{p.description&&<p>{p.description}</p>}</>;
    metrics=<DetailMetrics items={[{label:'Eventi nelle fonti',value:p.events?.length||0},{label:'Montagne collegate',value:p.mountainCount||0},{label:'Vie collegate',value:p.routeCount||0},{label:'Persone correlate',value:p.relatedPersonCount||0}].filter(x=>x.value>0)}/>;
    if(p.biography)sections.push({id:'biografia',title:'Biografia',content:<>{p.biography.split(/\n+/).filter(Boolean).map((text,i)=><p key={i}>{text}</p>)}<details><summary>Fonti biografiche</summary><Sources refs={p.biographySources||[]}/></details></>});
    if(p.activityPlaces?.length)sections.push({id:'territori',title:'Le montagne delle sue imprese',content:<><p>Montagne associate agli eventi nelle fonti; corrispondenze territoriali in revisione.</p><MoreCards items={p.activityPlaces.map(x=><EditorialCard key={x.point.id} name={x.point.name} link={x.href} photo={x.image}><p>{x.count} attestazioni</p>{x.events?.slice(0,3).map(e=><p key={e.id}><a href={href('prime-ascensioni',e.id)}>{e.date||'Data da verificare'} · {labels[e.type]||'Evento storico'}</a></p>)}</EditorialCard>)}/></>});
    if(p.featuredRoutes?.length)sections.push({id:'vie',title:'Vie alpinistiche collegate',content:<MoreCards items={p.featuredRoutes.map(r=><EditorialCard key={r.id} name={r.name} link={href('vie-alpinistiche',r.id)} photo={r.image}><p>{r.context}</p>{r.metrics?.length?<p>{r.metrics.map(m=>m.label+' '+m.value).join(' · ')}</p>:null}{r.events?.slice(0,2).map(e=><p key={e.id}><a href={href('prime-ascensioni',e.id)}>{e.date||'Data da verificare'} · {labels[e.type]||'Evento storico'}</a></p>)}</EditorialCard>)}/>});
    sections.push({id:'cronologia',title:'Cronologia delle imprese',content:<EventsList events={p.events||[]}/>});
    if(p.associatedPeople?.length)sections.push({id:'persone',title:'Persone nelle stesse imprese',content:<><p>Persone citate negli stessi eventi. La partecipazione alla medesima cordata richiede conferma storica.</p><MoreCards items={p.associatedPeople.map(r=><EditorialCard key={r.id} name={r.name} link={href('alpinisti',r.id)} photo={r.image}><p>{r.eventCount} eventi in comune</p><a href={href('prime-ascensioni',r.eventIds[0])}>Consulta l’attestazione</a></EditorialCard>)}/></>});
    if(p.documentaryPhotos?.length)sections.push({id:'archivio-fotografico',title:'Archivio fotografico',content:<EditorialCards>{p.documentaryPhotos.map((photo,i)=><figure key={photo.url+'-'+i} className="cbv1-dossier__editorial-card"><PhotoVisual photo={photo}/><figcaption><PhotoCredit photo={photo}/></figcaption></figure>)}</EditorialCards>});
    if(p.aliases?.length)sections.push({id:'nomi',title:'Nomi e alias',content:<details><summary>Varianti documentate</summary><p>{p.aliases.join(' · ')}</p></details>});
    if(p.identityCandidates?.some(r=>r.personId))sections.push({id:'identita',title:'Identità correlate da verificare',content:<ul>{p.identityCandidates.filter(r=>r.personId).map((r,i)=><li key={i}><a href={href('alpinisti',r.personId!)}>{index.people.find(x=>x.id===r.personId)?.name||r.personId}</a> · corrispondenza candidata</li>)}</ul>});
    
    // Common events are not automatically proof of a shared rope team.
    if(p.qid)sections.push({id:'fonti',title:'Riferimenti',content:<p><a href={'https://www.wikidata.org/wiki/'+encodeURIComponent(p.qid)} target="_blank" rel="noreferrer">Scheda Wikidata</a> · ID stabile {p.id}</p>});

  }else if(category==='prime-ascensioni'){
    const e=item as Historic;eyebrow=eventLabel(e).toLocaleUpperCase('it-IT');summary=<>{e.date||'Data da determinare'}{e.precision?.includes('candidate')?' · data candidata':''}</>;
    metrics=<DetailMetrics items={[{label:'Riferimenti a persone',value:e.personCount},{label:'Fonti',value:e.sources?.length||0}]}/>;
    if(e.subjectKind==='route'&&index.routes.some(r=>r.id===e.subjectId))sections.push({id:'itinerario',title:'Itinerario',content:<a href={href('vie-alpinistiche',e.subjectId)}>{e.name}</a>});
    sections.push({id:'partecipanti',title:'Persone citate nelle fonti',content:e.participants?.length?<ul>{e.participants.map((p,i)=><li key={p.personId+'-'+i}><a href={href('alpinisti',p.personId)}>{p.name}</a> · {roleLabel(p.role)}{p.evidence.url&&<> · {sourceLink(p.evidence)}</>}</li>)}</ul>:<p>Attribuzione non ancora risolta.</p>});
    if(e.mentions?.length)sections.push({id:'menzioni',title:'Menzioni originali da riconciliare',content:<ul>{e.mentions.map(m=><li key={m.id}>{m.personId?<a href={href('alpinisti',m.personId)}>{m.name}</a>:m.name} · da verificare{m.evidence.url&&<> · {sourceLink(m.evidence)}</>}</li>)}</ul>});
    sections.push({id:'fonti',title:'Fonti e attestazioni',content:<Sources refs={e.sources||[]}/>});
  }else{
    const r=item as Route;summary='Dati dichiarati dalle fonti. Non costituiscono indicazioni di sicurezza, accesso o percorribilità.';
    summary=<>{r.context&&<p>{r.context}</p>}{r.descriptionSummary&&<p>{r.descriptionSummary}</p>}<small>Relazione di fonte, non indicazioni di sicurezza o condizioni attuali.</small></>;
    metrics=<DetailMetrics items={r.metrics?.length?r.metrics:[{label:'Eventi storici',value:r.events?.length||0}]}/>;
    if(r.sourceDescription)sections.push({id:'descrizione',title:'Relazione della via',content:<><p><small>Testo della fonte · lingua {r.sourceDescription.language}</small></p>{r.sourceDescription.text.split(/\n+/).filter(Boolean).map((p,i)=><p key={i}>{p}</p>)}{r.sourceDescription.gear&&<><h3>Materiale</h3><p>{r.sourceDescription.gear}</p></>}{r.sourceDescription.remarks&&<><h3>Note</h3><p>{r.sourceDescription.remarks}</p></>}{r.sourceDescription.sourceUrl&&<p><a href={r.sourceDescription.sourceUrl} target="_blank" rel="noreferrer">Relazione originale</a> · {r.sourceDescription.licence}</p>}</>});
    const facts=Object.entries(r.facts||{}).filter(([field,values])=>fieldLabels[field]&&values.some(v=>typeof v.value!=='object'||Array.isArray(v.value))).map(([field,values])=>({label:fieldLabels[field]||field,value:<>{values.map((v,i)=><span key={i}>{i?' · ':''}{typeof v.value==='object'?Array.isArray(v.value)?v.value.map(String).join(', '):JSON.stringify(v.value):String(v.value)}{v.unit?' '+v.unit:''}{v.sourceUrl&&<> · <a href={v.sourceUrl} target="_blank" rel="noreferrer">fonte</a></>}</span>)}</>}));
    if(facts.length)sections.push({id:'dati',title:'Scheda tecnica',content:<details><summary>Altri dati dichiarati dalla fonte</summary><DetailFacts rows={facts}/></details>});
    if(r.sourceHistory)sections.push({id:'storia-fonte',title:'Storia della via nella fonte',content:<><p><small>Testo storico originale · lingua {r.sourceHistory.language} · attribuzioni da verificare</small></p>{r.sourceHistory.text.split(/\n+/).filter(Boolean).map((p,i)=><p key={i}>{p}</p>)}{r.sourceHistory.sourceUrl&&<p><a href={r.sourceHistory.sourceUrl} target="_blank" rel="noreferrer">Fonte originale</a> · {r.sourceHistory.licence}{r.sourceHistory.localeVersion!=null?' · revisione '+r.sourceHistory.localeVersion:''}</p>}</>});
    if(r.events?.length)sections.push({id:'storia',title:'Eventi e aperture documentati nelle fonti',content:<EventsList events={r.events}/>});
    if(r.related?.length)sections.push({id:'luoghi',title:'Luoghi associati dalle fonti',content:<ul>{r.related.map((p,i)=><li key={p.id+'-'+i}>{p.name}{p.sourceUrl&&<> · <a href={p.sourceUrl} target="_blank" rel="noreferrer">Fonte</a></>}</li>)}</ul>});
  }
  if(item.image&&category!=='alpinisti')sections.unshift({id:'foto',title:item.image.kind==='territory'?'La montagna':'Immagine documentaria',content:<figure className="cbv1-dossier__media"><PhotoVisual key={item.image.url} photo={item.image}/><figcaption><PhotoCredit photo={item.image}/></figcaption></figure>});
  const rel=(item as Person|Historic|Route).atlasRelations;
  if(rel?.length)sections.push({id:'atlante',title:'Luoghi e schede collegate',content:<Links items={rel}/>});
  return <DossierPageShell category="alpinisti" backHref={href(category)} backLabel={'Torna a '+catLabel[category].toLowerCase()} stage={<MapStage items={[item]} category={category} detail/>}><Nav category={category}/><DossierTemplate eyebrow={eyebrow} title={item.name} summary={summary} identityMedia={category==='alpinisti'&&item.image?<figure className="cbv1-dossier__portrait"><PhotoVisual key={item.image.url} photo={item.image}/><figcaption><PhotoCredit photo={item.image}/></figcaption></figure>:undefined} metrics={metrics} actions={<nav className="cb-browse-tabs" aria-label="Sezioni della scheda">{sections.filter(s=>['biografia','territori','vie','cronologia','persone','archivio-fotografico','descrizione','dati','storia','atlante'].includes(s.id)).map(s=><button type="button" key={s.id} onClick={()=>document.getElementById(s.id)?.scrollIntoView({behavior:'smooth',block:'start'})}>{s.title}</button>)}</nav>} sections={sections}/></DossierPageShell>;
}
export function AlpinismPreviewPage(){
  const [location,setLocation]=useState(state);
  const [index,setIndex]=useState<Index|null>(null);
  const [error,setError]=useState<string|null>(null);
  const [detail,setDetail]=useState<Item|null>(null);
  const [query,setQuery]=useState('');const [limit,setLimit]=useState(24);const [priority,setPriority]=useState(true);
  const [eventType,setEventType]=useState('');const [withHistory,setWithHistory]=useState(false);const [showArchive,setShowArchive]=useState(false);
  const [highlight,setHighlight]=useState<string|null>(null);
  useEffect(()=>{const on=()=>{setLocation(state());setLimit(24);setHighlight(null);};window.addEventListener('hashchange',on);return()=>window.removeEventListener('hashchange',on);},[]);
  useEffect(()=>{const c=new AbortController();json<Index>('index.json',c.signal).then(d=>{if(d.publicationAllowed!==false)throw Error('Archivio non autorizzato per anteprima');setIndex(d);}).catch(e=>{if(!c.signal.aborted)setError(String(e));});return()=>c.abort();},[]);
  const {category,id}=location;
  const items=useMemo(()=>!index?[]:category==='alpinisti'?index.people:category==='prime-ascensioni'?index.events:index.routes,[index,category]);
  const selected=items.find(i=>i.id===id);
  useEffect(()=>{setDetail(null);if(!selected?.file)return;setError(null);const c=new AbortController();json<Item>(selected.file,c.signal).then(setDetail).catch(e=>{if(!c.signal.aborted)setError(String(e));});return()=>c.abort();},[selected]);
  const filtered=useMemo(()=>items.filter(i=>{
    if(category==='alpinisti'&&priority&&!i.catalogReady)return false;
    if(category!=='alpinisti'&&!showArchive&&!i.catalogReady)return false;
    if(category==='vie-alpinistiche'&&withHistory&&!i.eventCount)return false;
    if(category==='prime-ascensioni'&&eventType&&(!isEvent(i)||i.type!==eventType))return false;
    return !query||normalize([i.name,i.context||'',i.id,...(i.aliases||[]),isEvent(i)?[i.date||'',...(i.personReferences||[]).map(r=>r.name)].join(' '):''].join(' ')).includes(normalize(query));
  }).sort((a,b)=>(b.score||0)-(a.score||0)||a.name.localeCompare(b.name,'it')),[items,category,query,priority,withHistory,eventType,showArchive]);
  const shown=useMemo(()=>filtered.slice(0,limit),[filtered,limit]);
  if(id&&detail&&index&&detail.id===id)return <Detail category={category} item={detail} index={index}/>;
  const filters=<div className="cb-column cb-gap-2"><Nav category={category}/><label>Ricerca <input type="search" value={query} placeholder={'Cerca '+catLabel[category].toLowerCase()} onChange={e=>{setQuery(e.target.value);setLimit(24);}}/></label>{category==='alpinisti'&&<label><input type="checkbox" checked={priority} onChange={e=>{setPriority(e.target.checked);setLimit(24);}}/> Solo schede con biografia e collegamenti</label>}{category!=='alpinisti'&&<label><input type="checkbox" checked={showArchive} onChange={e=>{setShowArchive(e.target.checked);setLimit(24);}}/> Includi archivio incompleto</label>}{category==='vie-alpinistiche'&&<label><input type="checkbox" checked={withHistory} onChange={e=>{setWithHistory(e.target.checked);setLimit(24);}}/> Solo vie con storia</label>}{category==='prime-ascensioni'&&<label>Tipo di evento <select value={eventType} onChange={e=>{setEventType(e.target.value);setLimit(24);}}><option value="">Tutti</option>{Object.entries(labels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>}</div>;
  return <AtlasShell layout="index" brand={<V1Brand/>} categories={<V1Categories active="alpinisti"/>} floatingNavigation={<V1FloatingNavigation/>} filters={filters} stage={<MapStage items={shown} highlight={highlight} category={category}/>} stageLabel="Mappa delle posizioni documentate" railLabel="Indice storico e filtri" railFooter={<p className="cbv1-rail__source">Anteprima non pubblicata · fonti e attribuzioni da verificare</p>}>
    {error&&<p role="alert">{error}</p>}
    {id&&<p role="status">{selected?'Caricamento scheda…':index?'Riferimento non presente in questo indice.':'Caricamento archivio…'}</p>}
    <IndexTemplate title={categoryTitles[category]} description={catDesc[category]} headingSlot={<span className="cbv1-index__eyebrow">ATLANTE / STORIA · ANTEPRIMA</span>} items={shown} getKey={i=>i.id} resultLabel={()=>index?shown.length+' di '+filtered.length.toLocaleString('it-IT')+' risultati':'Caricamento archivio…'} emptyMessage={index?'Nessuna scheda soddisfa i filtri. Puoi includere l’archivio in revisione.':'Caricamento archivio…'} renderRow={i=><IndexResultRow href={href(category,i.id)} title={i.name} eyebrow={isEvent(i)?eventLabel(i):category==='vie-alpinistiche'?'VIA ALPINISTICA':candidateLabel(i)} summary={isEvent(i)?[i.date,(i.personReferences||[]).map(r=>r.name).slice(0,3).join(', ')].filter(Boolean).join(' · '):category==='alpinisti'?[life(i as Person),i.descriptionSummary].filter(Boolean).join(' · '):i.descriptionSummary} facts={i.context||undefined} metrics={category==='alpinisti'?[{label:'Montagne',value:(i as Person).mountainCount||0},{label:'Vie',value:(i as Person).routeCount||0},{label:'Eventi',value:i.eventCount||0}].filter(x=>x.value>0):i.metrics?.slice(0,3)} media={i.image?<PhotoVisual key={i.image.url} photo={i.image}/>:undefined} mediaCaption={i.image?i.image.kind==='territory'?'Contesto · '+i.image.subject:'Immagine documentaria · '+i.image.author:undefined} missingMediaLabel="Foto non disponibile" highlighted={highlight===i.id} onHighlight={on=>setHighlight(on?i.id:null)}/>}/>
    {shown.length<filtered.length&&<button type="button" className="cbv1-index__more" onClick={()=>setLimit(v=>v+24)}>Mostra altri risultati</button>}
  </AtlasShell>;
}
