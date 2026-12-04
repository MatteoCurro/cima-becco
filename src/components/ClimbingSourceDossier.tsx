import { AtlasIcon } from './AtlasIcon';
/** Reusable source-document dossier: one page for each OSM route, crag, area,
 * and OpenBeta climb. No G1/G2 or indexed page is implied.
 * Bibbia §§13–18,30–32; no inferred access, safe anchors or quickdraws.
 */
import {useEffect,useMemo,useState} from 'react';
import {AlpineAtlasMap,type NaturalSourceLine,type NaturalMapPoint} from './AlpineAtlasMap';
import {FaIcon} from './FaIcon';
import {ClimbingFacts,ClimbingHero,ClimbingSection,ClimbingRouteExplorer,
  ClimbingRoutePager,OpenBetaClimbingHero,climbingSourceOverview,climbingSourceMetrics,
  sourceName} from './ClimbingDossierVisual';
import {SiteHeader,SiteFooter} from './SiteChrome';
import {MapContextLabel} from './MapContextLabel';
import {DetailJumpNav} from './DetailJumpNav';
import {NearbyAtlasPlaces} from './NearbyAtlasPlaces';
import {loadAlpinePlaces,alpinePlaceLink,type AlpinePlace} from '../lib/alpinePlaces';
import {straightLineKm,type NearbyAtlasPlace} from '../lib/nearbyAtlas';
import {buildClimbingRouteGraph} from '../lib/climbingInventoryRelations';
import {buildClimbingDossierScene,type ClimbingDossierScene} from '../lib/climbingDossierScene';
import {climbingCragTechnicalFacts,climbingRouteTechnicalFacts,
  summarizeClimbingCragRoutes,sourceClimbingHazards,sourceTag} from '../lib/climbingTechnicalMetadata';
import type {ClimbingRichCatalogue,ClimbingOsmInventoryRecord,ClimbingOpenBetaRoute}
  from '../lib/climbingRichSources';
import '../alpineExplore.css';
import './climbingDossier.css';

const EMPTY_NATURAL_LINES:NaturalSourceLine[]=[];
const EMPTY_PLACES:AlpinePlace[]=[];
type EntityKind='via'|'luogo';
const idPattern=/^(?:osm:(?:node|way|relation):[1-9]\d{0,14}|openbeta:climb:[0-9a-f-]{36})$/;
const fmt=(v:number)=>v.toLocaleString('it-IT',{maximumFractionDigits:1});
export function climbingDossierHref(kind:EntityKind,id:string):string{
  return import.meta.env.BASE_URL+'falesie/?'+kind+'='+encodeURIComponent(id);
}
export function climbingDossierQuery(query:string):{kind:EntityKind;id:string}|null{
  const p=new URLSearchParams(query);
  const keys=[...p.keys()].filter(k=>k==='via'||k==='luogo');
  if(keys.length!==1)return null;
  const kind=keys[0] as EntityKind;
  const id=p.get(kind)||'';
  return idPattern.test(id)?{kind,id}:null;
}
const osmName=(r:ClimbingOsmInventoryRecord)=>
  r.name||(r.sourceKind==='route'?'Via senza nome':r.sourceKind==='area'?'Area senza nome':'Falesia senza nome')
    +' · ID '+r.id.replace('osm:','');
const numeric=(n:number|null|undefined,unit:string)=>
  n!=null?fmt(n)+' '+unit:'Non disponibile';
const typeLabel=(kind:ClimbingOsmInventoryRecord['sourceKind'])=>
  kind==='route'?'Via':kind==='area'?'Area':kind==='crag'?'Falesia o parete':'Riferimento tecnico';
/** Nearby alpine entities are real Atlas records and remain only proximity edges. */
function NearPlaces({lat,lng,places}:{lat:number;lng:number;places:readonly AlpinePlace[]}){
  const near=useMemo<NearbyAtlasPlace[]>(()=>places
    .filter(p=>Number.isFinite(p.lat)&&Number.isFinite(p.lng))
    .map(place=>({place,distanceKm:straightLineKm({lat,lng},place)}))
    .filter(p=>Number.isFinite(p.distanceKm)&&p.distanceKm<=25)
    .sort((a,b)=>a.distanceKm-b.distanceKm||a.place.name.localeCompare(b.place.name,'it')),
    [places,lat,lng]);
  return <ClimbingSection id="cb-climb-nearby" kicker="INTORNO ALLA PARETE"
    title="Rifugi, bivacchi e paesi vicini" icon="location-dot"
    description="Collegamenti alle schede dell'Atlante, con distanze in linea d'aria.">
    {([
      {kind:'rifugio' as const,title:'Rifugi nelle vicinanze',icon:'bed' as const,limit:7},
      {kind:'bivacco' as const,title:'Bivacchi nei dintorni',icon:'tent' as const,limit:5},
      {kind:'borgo' as const,title:'Località e paesi vicini',icon:'house' as const,limit:6},
    ]).map(group=>{
      const items=near.filter(p=>p.place.kind===group.kind).slice(0,group.limit);
      return items.length?<div key={group.kind} className="cb-climb-nearby-group">
        <h3><FaIcon name={group.icon} size={15}/> {group.title}</h3>
        <NearbyAtlasPlaces items={items} embedded/>
      </div>:null;
    })}
    {!near.length&&<p className="cb-climb-muted">Nessun rifugio, bivacco o paese presente
      nel catalogo entro 25 km dal punto sorgente. Questo non esclude luoghi o servizi reali.</p>}
    <p className="cb-climb-muted">Vicinanza non significa collegamento escursionistico,
      accesso consentito, partenza o raggiungibilità. Il paese più vicino
      non coincide necessariamente con il comune amministrativo.</p>
  </ClimbingSection>;
}
function OsmBody({r,data,scene,places,onMapFocus}:{
  r:ClimbingOsmInventoryRecord;data:ClimbingRichCatalogue;
  scene:ClimbingDossierScene;places:readonly AlpinePlace[];
  onMapFocus:(route:ClimbingOsmInventoryRecord)=>void;
}){
  const graph=useMemo(()=>buildClimbingRouteGraph(data.inventory.records),[data.inventory.records]);
  const byId=useMemo(()=>new Map(data.inventory.records.map(x=>[x.id,x])),[data.inventory.records]);
  const group=graph.byParent.get(r.id);
  const linked=group?.linked??[],uncertain=group?.possible??[];
  const children=group?.childCrags??[],areas=group?.childAreas??[];
  const parents=[...new Set(r.uniqueParentSourceIds)]
    .map(id=>byId.get(id)).filter((p):p is ClimbingOsmInventoryRecord=>Boolean(p));
  // Only a single resolved source parent supplies "same crag" siblings.
  // Other declared parents remain candidate relationships, never silently merged.
  const primaryParent=scene.parent;
  const siblingRoutes=scene.siblings.filter(v=>v.id!==r.id);
  const nearbyCrags=useMemo(()=>data.inventory.records
    .filter(p=>p.sourceKind==='crag'&&p.id!==r.id&&
      !r.uniqueParentSourceIds.includes(p.id))
    .map(p=>({record:p,distanceKm:straightLineKm({lat:r.lat,lng:r.lng},p)}))
    .filter(p=>Number.isFinite(p.distanceKm)&&p.distanceKm<=8)
    .sort((a,b)=>a.distanceKm-b.distanceKm||a.record.id.localeCompare(b.record.id))
    .slice(0,8),[data.inventory.records,r.id,r.lat,r.lng,r.uniqueParentSourceIds]);
  const summary=useMemo(()=>summarizeClimbingCragRoutes(linked),[linked]);
  const fields=r.sourceKind==='route'?climbingRouteTechnicalFacts(r):[
    ...climbingCragTechnicalFacts(r,summary,r.routeCountReported),
    {label:'Pareti/sottoaree collegate',value:fmt(children.length+areas.length),
      note:'Gerarchia OSM, settori ancora da verificare'},
  ];
  const hazards=useMemo(()=>sourceClimbingHazards(r),[r]);
  const sourceAccess=sourceTag(r,'access','climbing:access');
  const sourceRestriction=sourceTag(r,'climbing:restriction','access:conditional');

  return <>
    <nav className="cb-climb-crumbs" aria-label="Percorso">
      <a href={import.meta.env.BASE_URL+'falesie/'}>Falesie</a>
      {parents.slice(0,3).map(p=><span key={p.id}> / <a href={climbingDossierHref('luogo',p.id)}>{osmName(p)}</a></span>)}
      <span> / {typeLabel(r.sourceKind)}</span>
    </nav>
    <p className="cb-climb-return-to-index">
      <a href={import.meta.env.BASE_URL+'falesie/?view=vie'}>Esplora tutte le vie censite</a>
      {' · '}<a href={import.meta.env.BASE_URL+'falesie/'}>Esplora falesie e aree</a>
    </p>
    <ClimbingHero name={sourceName(r)}
      kind={r.sourceKind==='route'?'via':r.sourceKind==='area'?'area':'falesia'}
      overview={climbingSourceOverview(r,r.sourceKind==='route'?null:summary,primaryParent)}
      metrics={climbingSourceMetrics(r,r.sourceKind==='route'?null:summary)}/>
    {r.sourceKind==='route'&&<ClimbingRoutePager routes={scene.siblings}
      index={scene.currentIndex} parent={primaryParent}
      href={target=>climbingDossierHref('via',target.id)}/>}
    {r.nestedCragSectorCandidate&&<p className="cb-climb-warning">
      Parete annidata secondo OSM: possibile settore, identità da verificare.</p>}
    {r.sourceKind==='route'&&!r.gradeReported&&<p className="cb-climb-warning">
      Via censita, grado non disponibile. L'identificativo rimane stabile
      per futuri arricchimenti.</p>}
    <DetailJumpNav items={[
      {id:'cb-climb-tech',label:'Dati'},
      ...(hazards.length?[{id:'cb-climb-hazards',label:'Segnalazioni'}]:[]),
      ...(parents.length?[{id:'cb-climb-parents',label:'Gerarchia'}]:[]),
      ...(linked.length+uncertain.length+children.length+areas.length?[{id:'cb-climb-children',label:'Vie e settori'}]:[]),
      ...(siblingRoutes.length||nearbyCrags.length?[{id:'cb-climb-climbing-links',label:'Altra arrampicata'}]:[]),
      ...(sourceTag(r,'access','climbing:access','climbing:restriction','access:conditional')
        ?[{id:'cb-climb-access',label:'Accesso'}]:[]),
      {id:'cb-climb-nearby',label:'Rifugi e dintorni'},
      {id:'cb-climb-map-panel',label:'Mappa delle vie'},
      {id:'cb-climb-source',label:'Fonte'},
    ]}/>
    <ClimbingSection id="cb-climb-tech" kicker="NUMERI E CARATTERISTICHE"
      title={r.sourceKind==='route'?'Il profilo tecnico della via':'La parete, i gradi e la roccia'}
      icon={r.sourceKind==='route'?'route':'mountain'}>
      <p className="cb-climb-source-note">Valori della fonte originale OSM, senza conversioni
        arbitrarie. “Non censito” significa che il campo non è disponibile,
        non che la misura o l'attrezzatura siano assenti.</p>
      <ClimbingFacts items={fields}/>
      {r.sourceKind!=='route'&&summary.gradeGroups.length>0&&<>
        <h3>Distribuzione reale dei gradi delle vie attribuite</h3>
        <p>Solo le vie collegate dalla struttura OSM; altre vie della falesia
          potrebbero non essere censite. Le scale diverse restano separate.</p>
        <div className="cb-climb-grade-breakdown">
          <table><thead><tr><th>Scala</th><th>Grado originale</th><th>Vie</th></tr></thead>
            <tbody>{summary.gradeGroups.map(g=><tr key={g.scale+':'+g.grade}>
              <td>{g.scale}</td><td>{g.grade}</td><td>{fmt(g.count)}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </>}
    </ClimbingSection>
    {hazards.length>0&&<ClimbingSection id="cb-climb-hazards" kicker="ATTENZIONE / OSM"
      title="Segnalazioni tecniche nella fonte" icon="triangle-exclamation">
      <p className="cb-climb-warning">Attenzione: sono tag OpenStreetMap di fonte,
        non avvisi ufficiali aggiornati né una valutazione della sicurezza.
        Verificare sempre condizioni e limitazioni presso enti e gestori.</p>
      <ul className="cb-climb-links">{hazards.map(h=><li key={h.tag}>
        <strong>{h.label}</strong>
        <small>{h.reported} · {h.tag}</small>
      </li>)}</ul>
    </ClimbingSection>}
    {(sourceAccess||sourceRestriction)&&<ClimbingSection id="cb-climb-access"
      kicker="CONDIZIONI DI ACCESSO" title="Accesso e limitazioni riportate" icon="location-dot">
      {sourceAccess&&<p><strong>Tag di accesso:</strong> {sourceAccess}</p>}
      {sourceRestriction&&<p><strong>Restrizione dichiarata:</strong> {sourceRestriction}</p>}
      <p className="cb-climb-warning">Questi tag non attestano apertura, praticabilità,
        autorizzazioni o sicurezza attuali. Consultare i gestori e gli avvisi ufficiali.</p>
    </ClimbingSection>}
    {parents.length>0&&<ClimbingSection id="cb-climb-parents" kicker="GERARCHIA OSM"
      title="Falesia, parete e area di appartenenza" icon="mountain">
      <ul className="cb-climb-links">{parents.map(p=><li key={p.id}>
        <a href={climbingDossierHref('luogo',p.id)}>{osmName(p)}</a>
        <small>{typeLabel(p.sourceKind)}</small>
      </li>)}</ul>
      {r.uniqueCragParentSourceIds.length>1&&<p className="cb-climb-warning">
        Più falesie candidate: i collegamenti non sono ancora verificati come identità editoriali.</p>}
    </ClimbingSection>}
    {(linked.length+uncertain.length+children.length+areas.length)>0&&
      <ClimbingSection id="cb-climb-children" kicker="CATALOGO DELLA PARETE"
        title="Settori e vie documentate" icon="route"
        description="Consulta le vie censite e localizzale sulla mappa: ogni via ha una propria scheda.">
        {areas.length>0&&<><h3>Sottoaree di origine</h3><ul className="cb-climb-links">
          {areas.map(p=><li key={p.id}><a href={climbingDossierHref('luogo',p.id)}>{osmName(p)}</a></li>)}
        </ul></>}
        {children.length>0&&<><h3>{r.sourceKind==='area'?'Falesie collegate':'Pareti annidate / settori candidati'}</h3>
          <ul className="cb-climb-links">{children.map(p=><li key={p.id}>
            <a href={climbingDossierHref('luogo',p.id)}>{osmName(p)}</a>
            {p.nestedCragSectorCandidate&&<small>Settore da confermare</small>}
          </li>)}</ul></>}
        {linked.length>0&&<><h3>Vie direttamente attribuite dalla fonte ({fmt(linked.length)})</h3>
          <ClimbingRouteExplorer routes={linked} onFocus={onMapFocus}/></>}
        {uncertain.length>0&&<><h3>Altre vie candidate ({fmt(uncertain.length)})</h3>
          <p>Relazioni multiple: non sono conteggiate come vie certe di questa falesia.</p>
          <ClimbingRouteExplorer routes={uncertain}/></>}
      </ClimbingSection>}
    {(siblingRoutes.length>0||nearbyCrags.length>0)&&
      <ClimbingSection id="cb-climb-climbing-links" kicker="ALTRE VIE E PARETI"
        title="Continua a esplorare" icon="mountain">
        {siblingRoutes.length>0&&<><h3>Tutte le vie della stessa falesia secondo OSM</h3>
          <ClimbingRouteExplorer routes={scene.siblings} selectedId={r.id} onFocus={onMapFocus}/>
          {primaryParent&&<p><a href={climbingDossierHref('luogo',primaryParent.id)}>
            <FaIcon name="mountain" size={15}/> Apri {sourceName(primaryParent)}
            e la sua mappa completa delle vie</a></p>}
        </>}
        {nearbyCrags.length>0&&<><h3>Altre falesie vicine geograficamente</h3>
          <p>Solo prossimità in linea d'aria, non appartenenza della via,
            accessibilità, relazione di settore o collegamento escursionistico.</p>
          <ul className="cb-climb-links">{nearbyCrags.map(p=><li key={p.record.id}>
            <a href={climbingDossierHref('luogo',p.record.id)}>{osmName(p.record)}</a>
            <small>{fmt(p.distanceKm)} km in linea d'aria</small>
          </li>)}</ul>
        </>}
      </ClimbingSection>}
    <NearPlaces lat={r.lat} lng={r.lng} places={places}/>
    <ClimbingSection id="cb-climb-source" kicker="PROVENIENZA"
      title="Fonte, posizione e aggiornamenti" icon="globe">
      <p>Identificativo stabile: <code>{r.id}</code>. OpenStreetMap (ODbL),
        estratto da OpenClimbing. Le coordinate di una relazione possono essere il centro della geometria,
        non l'attacco della via o il parcheggio.</p>
      <p>Coordinate di fonte: {r.lat.toFixed(5)}°, {r.lng.toFixed(5)}°.
        {r.pointMethod==='osm_geometry_center_not_access'
          ? ' Punto centrale indicativo della geometria OSM, non accesso tecnico.'
          : ' Punto sorgente OSM, non ingresso o attacco verificato.'}
        {r.sourceCheckedAt&&' · Rilevazione sorgente: '+r.sourceCheckedAt.slice(0,10)+'.'}</p>
      <a href={r.sourceUrl} target="_blank" rel="noreferrer">Apri record OSM originale <AtlasIcon name="arrow-up-right" size={14}/></a>
      {Object.keys(r.sourceGradeVariants??{}).length>0&&<p>
        Gradi di fonte: {Object.entries(r.sourceGradeVariants||{})
          .map(([k,v])=>k.replace('climbing:grade:','')+' '+v).join(' · ')}
      </p>}
    </ClimbingSection>
  </>;
}
function OpenBetaBody({r,places}:{r:ClimbingOpenBetaRoute;places:readonly AlpinePlace[]}){
  return <>
    <nav className="cb-climb-crumbs"><a href={import.meta.env.BASE_URL+'falesie/'}>Falesie</a> / OpenBeta</nav>
    <p className="cb-climb-return-to-index"><a href={import.meta.env.BASE_URL+'falesie/?view=vie'}>
      Consulta tutte le vie del catalogo</a></p>
    <OpenBetaClimbingHero r={r}/>
    <DetailJumpNav items={[
      {id:'cb-climb-tech',label:'Dati della via'},
      ...(r.point?[{id:'cb-climb-nearby',label:'Rifugi e dintorni'}]:[]),
      {id:'cb-climb-map-panel',label:'Posizione'},
      {id:'cb-climb-source',label:'Fonte'},
    ]}/>
    <ClimbingSection id="cb-climb-tech" kicker="METADATI OPENBETA"
      title="Dati tecnici dichiarati" icon="route">
      <ClimbingFacts items={[
        {label:'Gradi',value:Object.entries(r.gradesReported).map(([k,v])=>v+' ('+k+')').join(' / ')||'Non disponibile'},
        {label:'Lunghezza',value:numeric(r.lengthM,'m')},
        {label:'Punti fissi',value:numeric(r.boltsCountReported,'spit dichiarati')},
        {label:'Stile di arrampicata',value:r.typesReported?.join(' · ')||'Non censito',
          note:'Classificazione originale OpenBeta'},
        {label:'Prima ascensione (fonte)',value:r.firstAscentReported??'Non censito',
          note:'Attribuzione storica OpenBeta non verificata indipendentemente'},
        {label:'Classificazione protezioni (fonte)',
          value:r.safetyClassificationReported??'Non censito',
          note:'Non equivale a una verifica delle protezioni o della loro manutenzione attuale'},
        {label:'Rinvii consigliati',value:'Non disponibile',note:'Non derivabile dal numero di spit'},
        {label:'Sosta',value:'Non disponibile'},
        {label:'Corda consigliata',value:'Non disponibile'},
      ]}/>
      <p>Località indicate dalla fonte: {Object.values(r.sourceLocationLabels).filter(Boolean).join(' · ')||'Non disponibili'}</p>
      {r.safetyClassificationReported&&<p className="cb-climb-warning">
        La classificazione delle protezioni è una segnalazione storica della fonte;
        non conferma l'attuale presenza o sicurezza di spit, soste, ancoraggi o accessi.
      </p>}
    </ClimbingSection>
    {r.point&&<NearPlaces lat={r.point.lat} lng={r.point.lng} places={places}/>}
    <ClimbingSection id="cb-climb-source" kicker="PROVENIENZA"
      title="Fonte e identificativo" icon="globe"><p>UUID: <code>{r.id}</code>. Dati OpenBeta CC0.</p>
      <a href={r.sourceUrl} target="_blank" rel="noreferrer">Apri fonte originale <AtlasIcon name="arrow-up-right" size={14}/></a>
    </ClimbingSection>
  </>;
}
export function ClimbingSourceDossier({data,kind,id,loading}:{
  data:ClimbingRichCatalogue;kind:EntityKind;id:string;loading:boolean;
}){
  const [places,setPlaces]=useState<AlpinePlace[]>(EMPTY_PLACES);
  const [focusedSourceId,setFocusedSourceId]=useState(id);
  useEffect(()=>{
    let active=true;
    void loadAlpinePlaces().then(result=>{if(active)setPlaces(result.places);});
    return()=>{active=false;};
  },[]);
  useEffect(()=>setFocusedSourceId(id),[id]);
  const osm=data.inventory.records.find(r=>r.id===id);
  const ob=kind==='via'?data.openbeta.records.find(r=>r.id===id):null;
  const source=kind==='via'?(osm?.sourceKind==='route'?osm:null):
    osm&&(osm.sourceKind==='area'||osm.sourceKind==='crag')?osm:null;
  const scene=useMemo(()=>buildClimbingDossierScene(data.inventory.records,id),
    [data.inventory.records,id]);
  const point=source?{lat:source.lat,lng:source.lng}:ob?.point??null;
  const name=source?sourceName(source):ob?.name||'Via OpenBeta';
  const mapPoints=useMemo<NaturalMapPoint[]>(()=>source?scene.mapPoints:
    point?[{slug:id,name,lat:point.lat,lng:point.lng,subtype:'route'}]:[],
    [source,scene.mapPoints,point?.lat,point?.lng,id,name]);
  const focused=mapPoints.find(p=>p.slug===focusedSourceId);
  const selectedPoint=focused??(point?{lat:point.lat,lng:point.lng,name,icon:'mountain'}:null);
  const refuges=useMemo(()=>point?places
    .filter(p=>p.kind==='rifugio'&&
      Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&
      straightLineKm(point,p)<=25)
    .sort((a,b)=>straightLineKm(point,a)-straightLineKm(point,b))
    .slice(0,10):[],[places,point?.lat,point?.lng]);
  const focusedRecord=focused?data.inventory.records.find(r=>r.id===focused.slug):null;
  const focusIsDifferent=focusedRecord&&focusedRecord.id!==id;
  if(loading)return <div className="cb-climb-dossier"><SiteHeader sticky/>
    <main className="cb-climb-not-found"><h1>Caricamento della scheda…</h1></main></div>;
  if(!source&&!ob)return <div className="cb-climb-dossier"><SiteHeader sticky/>
    <main className="cb-climb-not-found"><h1>Entità non trovata</h1>
      <p>Nessuna entità fittizia viene aggiunta al censimento.</p>
      <a href={import.meta.env.BASE_URL+'falesie/'}>Torna alle falesie</a></main>
    <SiteFooter/></div>;
  return <div className="cb-explore-page cb-climb-dossier"><div className="cb-explore-screen">
    <SiteHeader sticky/>
    <main className="cb-explore-workspace cb-climb-dossier-workspace">
      <article className="cb-explore-list cb-climb-dossier-main">
        {source?<OsmBody r={source} data={data} scene={scene} places={places}
          onMapFocus={target=>{
            setFocusedSourceId(target.id);
            if(window.matchMedia('(max-width: 900px)').matches)
              document.getElementById('cb-climb-map-panel')?.scrollIntoView({
                behavior:'smooth',block:'start'});
          }}/>:
          ob?<OpenBetaBody r={ob} places={places}/>:null}
      </article>
      <section id="cb-climb-map-panel" className="cb-explore-map-panel cb-climb-dossier-map"
        aria-label="Mappa della falesia e delle vie documentate">
        <MapContextLabel kicker="ATLANTE · ARRAMPICATA" title="POSIZIONI."
          detail={source&&scene.mappedRoutes.length>0
            ?scene.mappedRoutes.length+' punti delle vie OSM · '+refuges.length+' rifugi vicini'
            :'Punto di fonte, non attacco verificato'}/>
        {point?<AlpineAtlasMap places={refuges} kind="rifugio"
          onSelect={place=>window.location.assign(alpinePlaceLink(place))}
          naturalPoints={mapPoints}
          naturalSourceLines={source?scene.mapLines:EMPTY_NATURAL_LINES}
          fitNaturalPoints={Boolean(source&&source.sourceKind!=='route'&&
            focusedSourceId===id&&mapPoints.length>1)}
          onNaturalSelect={item=>setFocusedSourceId(item.slug)}
          selectedPoint={selectedPoint?{lat:selectedPoint.lat,lng:selectedPoint.lng,
            name:selectedPoint.name,icon:'mountain'}:null}
          height="100%" caption="Punti OSM delle vie, parete e rifugi vicini; non attacchi né soste verificate"/>:
          <p className="cb-climb-warning">La fonte non contiene coordinate valide.</p>}
        {point&&<div className="cb-climb-map-key" aria-label="Legenda dei punti sulla mappa">
          <span><FaIcon name="mountain" size={13}/> Falesia / area</span>
          <span><FaIcon name="route" size={13}/> Vie di fonte OSM</span>
          {scene.mapLines.length>0&&<span><FaIcon name="route" size={13}/>
            {scene.mapLines.length} tracciati OSM originali</span>}
          {refuges.length>0&&<span><FaIcon name="bed" size={13}/> Rifugi entro 25 km</span>}
        </div>}
        {focusIsDifferent&&<div className="cb-climb-map-selected" role="status">
          <strong>{sourceName(focusedRecord)}</strong>
          {focusedRecord.gradeReported&&<span>{focusedRecord.gradeReported}</span>}
          <a href={climbingDossierHref(focusedRecord.sourceKind==='route'?'via':'luogo',
            focusedRecord.id)}>
            Apri {focusedRecord.sourceKind==='route'?'la via':'la falesia'}
            <FaIcon name="arrow-right" size={13}/>
          </a>
        </div>}
        <p className="cb-climb-map-disclaimer">I punti cartografati possono rappresentare
          il centro di geometrie OSM, non la posizione precisa degli attacchi.
          Le linee, quando presenti, sono geometrie originali di fonte OSM,
          non necessariamente il percorso verticale di ogni singolo tiro.
          I tiri L1, L2 e le soste sono visualizzabili soltanto se georeferenziati
          esplicitamente nella fonte: qui non vengono ricostruiti artificialmente.</p>
      </section>
    </main>
  </div><SiteFooter/></div>;
}
