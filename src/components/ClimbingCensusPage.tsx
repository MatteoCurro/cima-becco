import { AtlasIcon } from './AtlasIcon';
import {useEffect,useMemo,useState} from 'react';
import type {AlpinePlace} from '../lib/alpinePlaces';
import {loadClimbingSourceCensus,climbingSourceKindLabel,climbingSourceProviderLabel,
  type ClimbingSourceCensus,type ClimbingSourceKind,type ClimbingSourcePoint}
  from '../lib/climbingSourceCensus';
import {loadClimbingRichSources,type ClimbingRichCatalogue,type ClimbingOsmInventoryRecord} from '../lib/climbingRichSources';
import {buildClimbingRouteGraph} from '../lib/climbingInventoryRelations';
import {buildClimbingBrowseRoutes} from '../lib/climbingBrowseRoutes';
import {sourceRock,sourceOrientation,sourceWallHeightM} from '../lib/climbingTechnicalMetadata';
import {ClimbingSourceDossier,climbingDossierHref,climbingDossierQuery} from './ClimbingSourceDossier';
import {SiteHeader,SiteFooter} from './SiteChrome';
import {ExploreNavigation} from './ExploreNavigation';
import {AlpineAtlasMap,type NaturalMapPoint} from './AlpineAtlasMap';
import {MapContextLabel} from './MapContextLabel';
import {FaIcon} from './FaIcon';
import {usePageTitle} from '../lib/pageTitle';
import '../alpineExplore.css';
import './climbingCensus.css';

const EMPTY:ClimbingSourceCensus={generatedAt:null,recordCount:0,records:[]};
const NO_PLACES:AlpinePlace[]=[];
const EMPTY_RICH:ClimbingRichCatalogue={
  inventory:{generatedAt:null,recordCount:0,sourceTypeCounts:{},records:[]},
  osm:{generatedAt:null,richCragCount:0,crags:[],routes:[]},
  openbeta:{generatedAt:null,records:[]}
};
const LABELS:{id:'all'|ClimbingSourceKind;label:string}[]=[
  {id:'all',label:'Tutte'},
  {id:'crag',label:'Falesie'},
  {id:'area',label:'Aree'},
  {id:'sector',label:'Settori'},
  {id:'unclassified',label:'Da classificare'},
];
const fmt=(count:number)=>count.toLocaleString('it-IT');

export function ClimbingCensusPage(){
  const [dataset,setDataset]=useState<ClimbingSourceCensus>(EMPTY);
  const [rich,setRich]=useState<ClimbingRichCatalogue>(EMPTY_RICH);
  const [loaded,setLoaded]=useState(false);
  const [richLoaded,setRichLoaded]=useState(false);
  const [error,setError]=useState<string|null>(null);
  const [richError,setRichError]=useState<string|null>(null);
  const [query,setQuery]=useState('');
  const [kind,setKind]=useState<'all'|ClimbingSourceKind>('all');
  const [browseMode,setBrowseMode]=useState<'places'|'routes'>(()=>
    new URLSearchParams(window.location.search).get('view')==='vie'?'routes':'places');
  const [provider,setProvider]=useState<'all'|'osm'|'openbeta'>('all');
  const [selectedId,setSelectedId]=useState<string|null>(null);
  const [mobileTab,setMobileTab]=useState<'list'|'map'>('list');
  const [limit,setLimit]=useState(32);
  const [unresolvedLimit,setUnresolvedLimit]=useState(40);
  const detailQuery=climbingDossierQuery(window.location.search);
  const detailTitle=detailQuery?rich.inventory.records.find(r=>r.id===detailQuery.id)?.name||
    rich.openbeta.records.find(r=>r.id===detailQuery.id)?.name:null;
  usePageTitle(detailQuery?(detailTitle||'Scheda di arrampicata')+' · Cima Becco':
    'Falesie e aree di arrampicata · Atlante · Cima Becco');
  useEffect(()=>{
    let active=true;
    void loadClimbingSourceCensus()
      .then(result=>{if(active)setDataset(result);})
      .catch(()=>{if(active)setError('Il censimento non è disponibile. I record sorgente non sono stati sostituiti con dati simulati.');})
      .finally(()=>{if(active)setLoaded(true);});
    return()=>{active=false;};
  },[]);
  useEffect(()=>{
    let active=true;
    void loadClimbingRichSources().then(data=>{
      if(active){setRich(data);setRichLoaded(true);}
    }).catch(()=>{if(active){setRichLoaded(true);setRichError('Inventario nazionale delle vie non disponibile. Nessun dato simulato viene mostrato.');}});
    return()=>{active=false;};
  },[]);
  const richById=useMemo(()=>new Map(rich.osm.crags.map(c=>[c.id,c])),[rich.osm.crags]);
  const osmSourceById=useMemo(()=>new Map(rich.inventory.records.map(c=>[c.id,c])),
    [rich.inventory.records]);
  const inventoryGraph=useMemo(()=>buildClimbingRouteGraph(rich.inventory.records),[rich.inventory.records]);
  const sourceRouteLabel=(route:ClimbingOsmInventoryRecord)=>
    route.name||'Via senza nome · ID '+route.id.replace('osm:','');
  const sourceGradeLabel=(route:ClimbingOsmInventoryRecord)=>
    route.gradeReported
      ? route.gradeReported+(route.gradeSystemReported?' · '+route.gradeSystemReported:' · scala non indicata')
      : 'Grado non censito';
  // Exact shared OSM source ID only. Never match OpenBeta via name/proximity.
  const combined=useMemo(()=>{
    const index=new Map(dataset.records.map(r=>[r.id,r]));
    for(const p of rich.inventory.records){
      if(p.sourceKind!=='crag'&&p.sourceKind!=='area')continue;
      const known=index.get(p.id);
      if(known){
        // Enrich only identical OSM IDs; OSM coverage is not an independent
        // second source and must not produce duplicate crag cards.
        if(known.sourceProvider==='osm')index.set(p.id,{
          ...known,
          rockReported:known.rockReported??sourceRock(p),
          exposureReported:known.exposureReported??sourceOrientation(p),
          routesCountReported:known.routesCountReported??p.routeCountReported,
        });
        continue;
      }
      index.set(p.id,{
        id:p.id,kind:p.sourceKind,name:p.name||((p.sourceKind==='crag'?'Falesia':'Area')+' senza nome · '+p.id.replace('osm:','')),
        lat:p.lat,lng:p.lng,
        sourceProvider:'osm',sourceUrl:p.sourceUrl,sourceLicence:'ODbL-1.0',
        sourceCheckedAt:rich.inventory.generatedAt,pointMethod:p.pointMethod,
        rockReported:sourceRock(p),exposureReported:sourceOrientation(p),
        routesCountReported:p.routeCountReported,
        qualityGate:'G0',sourceOnly:true,previewOnly:true,
        individualPageAllowed:false,seoIndexable:false,
        accessVerified:false,hierarchyVerified:false,geometryVerified:false
      } as ClimbingSourcePoint);
    }
    for(const c of rich.osm.crags){
      if(!index.has(c.id))index.set(c.id,{
        id:c.id,kind:'crag',name:c.name,lat:c.lat,lng:c.lng,
        sourceProvider:'osm',sourceUrl:c.sourceUrl,sourceLicence:'ODbL-1.0',
        sourceCheckedAt:rich.osm.generatedAt,
        pointMethod:c.geoMethod,
        rockReported:null,exposureReported:null,
        routesCountReported:c.routeCountReported,
        qualityGate:'G0',sourceOnly:true,previewOnly:true,
        individualPageAllowed:false,seoIndexable:false,
        accessVerified:false,hierarchyVerified:false,geometryVerified:false
      } as ClimbingSourcePoint);
    }
    return Array.from(index.values());
  },[dataset.records,rich.osm.crags,rich.osm.generatedAt,rich.inventory.records,rich.inventory.generatedAt]);
  const routeCatalogue=useMemo(()=>buildClimbingBrowseRoutes(rich.inventory,rich.openbeta),
    [rich.inventory,rich.openbeta]);
  const visibleRoutes=useMemo(()=>{
    const needle=query.trim().toLocaleLowerCase('it-IT');
    return routeCatalogue.filter(r=>(provider==='all'||provider===r.provider)&&
      (!needle||r.searchText.includes(needle)));
  },[routeCatalogue,query,provider]);
  const visible=useMemo(()=>{
    const needle=query.trim().toLocaleLowerCase('it-IT');
    return combined.filter(r=>
      (kind==='all'||r.kind===kind)&&
      (provider==='all'||r.sourceProvider===provider)&&
      (!needle||r.name.toLocaleLowerCase('it-IT').includes(needle)||
        (inventoryGraph.byParent.get(r.id)?.linked.some(v=>v.name?.toLocaleLowerCase('it-IT').includes(needle))??false))
    ).sort((a,b)=>a.name.localeCompare(b.name,'it-IT')||a.id.localeCompare(b.id));
  },[combined,query,kind,provider,inventoryGraph]);
  const browseCount=browseMode==='routes'?visibleRoutes.length:visible.length;
  const browseReady=browseMode==='routes'?richLoaded:loaded;
  const mapPoints=useMemo<NaturalMapPoint[]>(()=>browseMode==='routes'
    ? visibleRoutes.flatMap(r=>(r.lat!=null&&r.lng!=null&&
        Number.isFinite(r.lat)&&Number.isFinite(r.lng))
        ? [{slug:r.id,name:r.name,lat:r.lat,lng:r.lng,subtype:'route'}] : [])
    : visible.map(r=>({slug:r.id,name:r.name,lat:r.lat,lng:r.lng,subtype:r.kind})),
    [browseMode,visible,visibleRoutes]);
  const selected=visible.find(r=>r.id===selectedId)||null;
  const selectedRoute=browseMode==='routes'?visibleRoutes.find(r=>r.id===selectedId):undefined;
  const selectedPoint=selected?{lat:selected.lat,lng:selected.lng,name:selected.name,icon:'mountain'}
    :selectedRoute?.lat!=null&&selectedRoute.lng!=null
      ? {lat:selectedRoute.lat,lng:selectedRoute.lng,name:selectedRoute.name,icon:'mountain'}:null;
  useEffect(()=>{setLimit(browseMode==='routes'?96:32);setUnresolvedLimit(40);setSelectedId(null);},
    [query,kind,provider,browseMode]);
  const choose=(r:ClimbingSourcePoint)=>{setSelectedId(r.id);setMobileTab('map');};
  if(detailQuery)return <ClimbingSourceDossier data={rich} kind={detailQuery.kind}
    id={detailQuery.id} loading={!richLoaded}/>;
  return <div className="cb-explore-page">
    <div className="cb-explore-screen">
      <SiteHeader sticky/>
      <ExploreNavigation active="falesie">
        <button type="button" className={browseMode==='routes'?'cb-facet-active':''}
          aria-pressed={browseMode==='routes'} onClick={()=>setBrowseMode('routes')}>
          Vie ({fmt(routeCatalogue.length)})
        </button>
        {LABELS.map(f=><button type="button" key={f.id}
          className={browseMode==='places'&&kind===f.id?'cb-facet-active':''}
          aria-pressed={browseMode==='places'&&kind===f.id}
          onClick={()=>{setBrowseMode('places');setKind(f.id);}}>{f.label}</button>)}
        <label className="cb-browse-sort">Fonte
          <select aria-label="Fonte dati" value={provider} onChange={e=>setProvider(e.target.value as typeof provider)}>
            <option value="all">Tutte le fonti</option>
            <option value="osm">OpenStreetMap</option>
            <option value="openbeta">OpenBeta</option>
          </select>
        </label>
        <span className="cb-browse-count">{browseReady?fmt(browseCount):'…'} in catalogo</span>
      </ExploreNavigation>
      <main className={'cb-explore-workspace cb-explore-mobile-'+mobileTab}>
        <section className="cb-explore-list" aria-label="Censimento aree di arrampicata">
          <div className="cb-explore-list-head">
            <label className="cb-explore-search"><span>Cerca per nome</span>
              <input type="search" placeholder={browseMode==='routes'?'Cerca via, grado o falesia…':'Cerca falesia o zona…'} value={query}
                onChange={e=>setQuery(e.target.value)}/>
            </label>
          </div>
          <div className="cb-explore-result-header">
            <h1>{browseMode==='routes'?'VIE DI ARRAMPICATA':'FALESIE'} <span>· {browseReady?fmt(browseCount):'…'} record di fonte</span></h1>
            <p>{browseMode==='routes'
              ? 'Tutte le vie acquisite da OSM e OpenBeta, incluse quelle senza nome, grado o falesia identificata. Ogni via apre una scheda.'
              : 'Località di fonte con elenchi di vie e gradi dove il rapporto OSM è esplicito.'}
              {browseMode==='places'&&<>
              {rich.inventory.recordCount>0
                ? <> · <strong>{fmt(rich.inventory.sourceTypeCounts.route??0)} vie totali acquisite</strong>
                  {' · '}{fmt(inventoryGraph.exactLinkedCount)} collegate a una falesia tramite OSM
                  {' · '}{fmt(inventoryGraph.unresolved.length)} da riconciliare</>
                : rich.osm.richCragCount>0
                  ? <> · <strong>{fmt(rich.osm.richCragCount)} falesie con vie collegate</strong>
                    {' · '}{fmt(rich.osm.routes.length)} vie con nome e grado</>
                  : null}</>}.
            </p>
          </div>
          <p className="cb-climbing-census-disclaimer">
            <strong>Censimento delle fonti.</strong> Una localizzazione sulla mappa non dimostra accessibilità,
            condizioni della roccia o sicurezza delle vie. Record OpenStreetMap e OpenBeta
            possono descrivere lo stesso luogo: non sono sommati come siti fisici unici.
            Anche una via senza grado o senza nome rimane censita con il proprio ID OSM.
            Il numero di vie riportato è sempre quello della fonte o delle vie effettivamente censite,
            non un totale dedotto dai soli gradi disponibili.
          </p>
          {browseMode==='routes'&&richError&&<div className="cb-explore-empty" role="status">
            <strong>Vie non disponibili</strong><p>{richError}</p>
          </div>}
          {browseMode==='places'&&loaded&&error&&<div className="cb-explore-empty" role="status">
            <strong>Catalogo non disponibile</strong><p>{error}</p>
          </div>}
          {browseReady&&!richError&&(!error||browseMode==='routes')&&browseCount===0&&<div className="cb-explore-empty">
            <strong>Nessun record trovato</strong>
            <p>Modifica i filtri oppure torna all’elenco completo.</p>
            <button type="button" onClick={()=>{setQuery('');setKind('all');setProvider('all');}}>Mostra tutti</button>
          </div>}
          <ul className="cb-explore-grid">
            {browseMode==='places'&&visible.slice(0,limit).map(r=>{
              const grouped=inventoryGraph.byParent.get(r.id);
              const linked=grouped?.linked??[];
              const possible=grouped?.possible??[];
              const children=grouped?.childCrags??[];
              const childAreas=grouped?.childAreas??[];
              const richCrag=richById.get(r.id);
              const source=osmSourceById.get(r.id);
              const hasDossier=source?.sourceKind==='crag'||source?.sourceKind==='area';
              const wallHeight=source?sourceWallHeightM(source):null;
              const gradedRoutes=linked.filter(v=>v.gradeReported!=null).length;
              return <li key={r.id}
              className={'cb-explore-card cb-climbing-census-card'+(r.id===selectedId?' is-selected':'')}>
              <button type="button" className="cb-explore-card-select"
                onClick={()=>hasDossier
                  ?window.location.assign(climbingDossierHref('luogo',r.id)):choose(r)}
                aria-label={(hasDossier?'Apri scheda di ':'Localizza sulla mappa ')+r.name}>
                <span className="cb-explore-card-body">
                  <span className="cb-explore-card-kicker">{climbingSourceKindLabel(r.kind).toUpperCase()}</span>
                  <strong className="cb-explore-card-name">{r.name}</strong>
                  <span className="cb-explore-card-meta">Fonte: {climbingSourceProviderLabel(r.sourceProvider)}</span>
                  <span className="cb-explore-card-facts">
                    {r.rockReported&&<span><strong>{r.rockReported}</strong><small>Roccia (fonte)</small></span>}
                    {r.routesCountReported!=null&&<span><strong>{fmt(r.routesCountReported)}</strong><small>Vie dichiarate</small></span>}
                    {r.exposureReported&&<span><strong>{r.exposureReported}</strong><small>Esposizione (fonte)</small></span>}
                    {wallHeight!=null&&<span><strong>{fmt(wallHeight)} m</strong><small>Altezza parete (fonte)</small></span>}
                    {linked.length>0&&<span><strong>{fmt(gradedRoutes)}/{fmt(linked.length)}</strong><small>Vie con grado</small></span>}
                  </span>
                  {(linked.length>0||possible.length>0||children.length>0||childAreas.length>0)&&<span className="cb-climbing-rich-badge">
                    {fmt(linked.length)} vie collegate dalla fonte (anche senza grado)
                    {possible.length>0&&<> · {fmt(possible.length)} collegamenti incerti</>}
                    {children.length>0&&<> · {fmt(children.length)} {r.kind==='area'?'falesie collegate':'pareti/settori candidati'}</>}
                    {childAreas.length>0&&<> · {fmt(childAreas.length)} sottoaree</>}
                    {richCrag?.gradeRangeOfCensusedRoutes&&<>
                      {' · '}gradi disponibili: {richCrag.gradeRangeOfCensusedRoutes.min}
                      {'–'}{richCrag.gradeRangeOfCensusedRoutes.max}
                      {' ('}{richCrag.gradeRangeOfCensusedRoutes.system}{')'}
                    </>}
                  </span>}
                  <span className="cb-climbing-census-locator">Posizione indicativa · non punto d’accesso</span>
                </span>
              </button>
              {(linked.length>0||possible.length>0||children.length>0||childAreas.length>0)&&<details className="cb-climbing-routes-details">
                <summary>Vie e organizzazione OSM: {fmt(linked.length)} collegate
                  {possible.length>0&&<> · {fmt(possible.length)} da verificare</>}
                </summary>
                <p>Elenco completo delle vie attribuite da relazioni OSM esplicite, anche prive di
                  nome o grado. Gli ID rimangono stabili per successivi arricchimenti.
                  Grado assente non significa via facile; il censimento non certifica accesso o sicurezza.</p>
                {children.length>0&&<div className="cb-climbing-child-crags">
                  <strong>{r.kind==='area'
                    ? 'Falesie collegate alla zona nelle relazioni OSM'
                    : 'Pareti o possibili settori subordinati (identità da verificare)'}</strong>
                  <ul>{children.map(child=><li key={child.id}>
                    <a href={climbingDossierHref('luogo',child.id)}>
                      {child.name||'Parete senza nome · '+child.id.replace('osm:','')}
                    </a>
                    <small>Relazione OSM dichiarata</small>
                  </li>)}</ul>
                </div>}
                {childAreas.length>0&&<div className="cb-climbing-child-crags">
                  <strong>Sottoaree presenti nella gerarchia OSM</strong>
                  <ul>{childAreas.map(area=><li key={area.id}>
                    <a href={climbingDossierHref('luogo',area.id)}>
                      {area.name||'Area senza nome · '+area.id.replace('osm:','')}
                    </a>
                    <small>Appartenenza dichiarata dalla fonte</small>
                  </li>)}</ul>
                </div>}
                {linked.length>0&&<ul>
                  {linked.map(route=><li key={route.id}>
                    <a href={climbingDossierHref('via',route.id)}>
                      {sourceRouteLabel(route)}
                    </a>
                    <strong>{sourceGradeLabel(route)}</strong>
                    {route.lengthMinReportedM!=null&&<small>
                      {fmt(route.lengthMinReportedM)} m (fonte)</small>}
                  </li>)}
                </ul>}
                {possible.length>0&&<div className="cb-climbing-possible-routes">
                  <strong>Attribuzione a questa falesia da verificare</strong>
                  <ul>{possible.map(route=><li key={route.id}>
                    <a href={climbingDossierHref('via',route.id)}>
                      {sourceRouteLabel(route)}</a>
                    <span>{sourceGradeLabel(route)}</span>
                    <small>Più relazioni OSM candidate</small>
                  </li>)}</ul>
                </div>}
              </details>}
              <div className="cb-climbing-card-actions">
                {hasDossier&&<a className="cb-climbing-card-primary"
                  href={climbingDossierHref('luogo',r.id)}>
                  <FaIcon name="mountain" size={15}/> Apri scheda falesia
                </a>}
                <button type="button" className="cb-climbing-card-map"
                  onClick={()=>choose(r)}>
                  <FaIcon name="map" size={15}/> Mappa
                </button>
              </div>
              <a className="cb-explore-card-detail cb-climbing-source-link"
                href={r.sourceUrl} target="_blank" rel="noreferrer">
                Consulta la fonte OSM <span aria-hidden="true"><AtlasIcon name="arrow-up-right" size={14}/></span>
              </a>
            </li>;
            })}
            {browseMode==='routes'&&visibleRoutes.slice(0,limit).map(route=><li key={route.id}
              className={'cb-explore-card cb-climbing-census-card cb-climbing-route-card'+
                (route.id===selectedId?' is-selected':'')}>
              <button type="button" className="cb-explore-card-select"
                onClick={()=>window.location.assign(climbingDossierHref('via',route.id))}
                aria-label={'Apri scheda della via '+route.name}>
                <span className="cb-explore-card-body">
                  <span className="cb-explore-card-kicker">VIA · {route.provider.toUpperCase()}</span>
                  <strong className="cb-explore-card-name">{route.name}</strong>
                  <span className="cb-explore-card-meta">{route.grade}</span>
                  {(route.lengthM!=null||route.pitchesCount!=null||route.boltsCount!=null)&&
                    <span className="cb-explore-card-facts">
                      {route.lengthM!=null&&<span><strong>{fmt(route.lengthM)} m</strong>
                        <small>Lunghezza fonte</small></span>}
                      {route.pitchesCount!=null&&<span><strong>{fmt(route.pitchesCount)}</strong>
                        <small>Tiri fonte</small></span>}
                      {route.boltsCount!=null&&<span><strong>{fmt(route.boltsCount)}</strong>
                        <small>Spit fonte</small></span>}
                    </span>}
                  {route.parent&&<span className="cb-climbing-rich-badge">
                    {route.parent.kind==='crag'?'Falesia':'Area'} fonte OSM: {route.parent.name}
                  </span>}
                  {!route.parent&&<span className="cb-climbing-census-locator">
                    Falesia da riconciliare · via conservata nel catalogo</span>}
                </span>
              </button>
              <div className="cb-climbing-card-actions">
                <a className="cb-climbing-card-primary"
                  href={climbingDossierHref('via',route.id)}>
                  <FaIcon name="route" size={15}/> Apri scheda della via
                </a>
                {route.lat!=null&&route.lng!=null&&
                  <button type="button" className="cb-climbing-card-map"
                    onClick={()=>{setSelectedId(route.id);setMobileTab('map');}}>
                    <FaIcon name="map" size={15}/> Mappa
                  </button>}
              </div>
              {route.parent&&<a className="cb-explore-card-detail"
                href={climbingDossierHref('luogo',route.parent.id)}>
                Apri {route.parent.kind==='crag'?'falesia':'area'} collegata dalla fonte
                <span aria-hidden="true"><AtlasIcon name="arrow-up-right" size={14}/></span></a>}
            </li>)}
          </ul>
          {browseCount>limit&&<button className="cb-explore-more" type="button"
            onClick={()=>setLimit(n=>n+(browseMode==='routes'?96:32))}>
            Mostra altri {Math.min(browseMode==='routes'?96:32,browseCount-limit)} record
          </button>}
          {browseMode==='places'&&inventoryGraph.unresolved.length>0&&<details className="cb-climbing-openbeta-route-list">
            <summary>{fmt(inventoryGraph.unresolved.length)} vie OSM ancora da collegare con certezza</summary>
            <p>Queste vie sono state importate e conservano ID, nome (se presente),
              grado originale (se censito) e ogni relazione dichiarata. Non sono state
              attribuite per semplice vicinanza o nome simile.</p>
            <ul>{inventoryGraph.unresolved.slice(0,unresolvedLimit).map(route=><li key={route.id}>
              <a href={climbingDossierHref('via',route.id)}>{sourceRouteLabel(route)}</a>
              <strong>{sourceGradeLabel(route)}</strong>
              <small>{route.uniqueCragParentSourceIds.length>1
                ? 'Più falesie candidate'
                : route.uniqueAreaParentSourceIds.length>1
                  ? 'Più aree candidate' : 'Genitore non identificato'}</small>
            </li>)}</ul>
            {unresolvedLimit<inventoryGraph.unresolved.length&&<button type="button"
              className="cb-explore-more" onClick={()=>setUnresolvedLimit(n=>n+40)}>
              Mostra altre {Math.min(40,inventoryGraph.unresolved.length-unresolvedLimit)} vie
            </button>}
          </details>}
          {browseMode==='places'&&rich.openbeta.records.length>0&&<details className="cb-climbing-openbeta-route-list">
            <summary>Altre {fmt(rich.openbeta.records.length)} vie OpenBeta con identità di settore da verificare</summary>
            <p>Fonte OpenBeta CC0. Queste vie non sono assegnate automaticamente a falesie omonime
              e non vengono posizionate su un accesso ricostruito.</p>
            <ul>{rich.openbeta.records.map(route=><li key={route.id}>
              <a href={climbingDossierHref('via',route.id)}>
                {route.name||'Via senza nome · ID '+route.id.replace('openbeta:climb:','')}
              </a>
              <span>{Object.entries(route.gradesReported).map(([scale,grade])=>scale+' '+grade).join(' · ')||'Grado non disponibile'}</span>
              {route.sourceLocationLabels.state_province&&<small>{route.sourceLocationLabels.state_province}</small>}
            </li>)}</ul>
          </details>}
          <p className="cb-explore-source">
            Informazioni di provenienza conservate per ciascun record. Crediti e licenze nella
            pagina centralizzata <a href={import.meta.env.BASE_URL+'fonti-e-crediti/'}>Fonti e crediti</a>.
            Nessuna via, sosta, chiodatura o stato di apertura viene dedotto dal censimento.
          </p>
        </section>
        <section className="cb-explore-map-panel" aria-label="Mappa falesie e aree">
          <MapContextLabel kicker="ATLANTE · ARRAMPICATA" title={browseMode==='routes'?'VIE.':'FALESIE.'}
            detail={fmt(mapPoints.length)+' posizioni di fonte'}/>
          <AlpineAtlasMap places={NO_PLACES} kind="borgo" naturalPoints={mapPoints}
            onNaturalSelect={point=>{setSelectedId(point.slug);}}
            selectedPoint={selectedPoint} height="100%" caption={browseMode==='routes'?'Posizioni delle vie censite · non attacchi verificati':'falesie e aree di arrampicata censite'}/>
          {selectedRoute&&<aside className="cb-climbing-map-preview" aria-label={'Selezionato: '+selectedRoute.name}>
            <button className="cb-explore-preview-close" type="button" onClick={()=>setSelectedId(null)} aria-label="Chiudi anteprima"><AtlasIcon name="close" size={16}/></button>
            <strong>{selectedRoute.name}</strong>
            <span>Via {selectedRoute.provider} · {selectedRoute.grade}</span>
            <a href={climbingDossierHref('via',selectedRoute.id)}>Apri scheda della via <AtlasIcon name="arrow-up-right" size={14}/></a>
            {selectedRoute.parent&&<a href={climbingDossierHref('luogo',selectedRoute.parent.id)}>
              Apri {selectedRoute.parent.kind==='crag'?'falesia':'area'} OSM <AtlasIcon name="arrow-up-right" size={14}/></a>}
          </aside>}
          {selected&&browseMode==='places'&&<aside className="cb-climbing-map-preview" aria-label={'Selezionato: '+selected.name}>
            <button className="cb-explore-preview-close" type="button" onClick={()=>setSelectedId(null)} aria-label="Chiudi anteprima"><AtlasIcon name="close" size={16}/></button>
            <strong>{selected.name}</strong>
            <span>{climbingSourceKindLabel(selected.kind)} · {climbingSourceProviderLabel(selected.sourceProvider)}</span>
            {osmSourceById.has(selected.id)&&
              <a href={climbingDossierHref('luogo',selected.id)}>
                Apri la scheda completa della falesia <AtlasIcon name="arrow-up-right" size={14}/>
              </a>}
            <a href={selected.sourceUrl} target="_blank" rel="noreferrer">Apri la fonte originale <AtlasIcon name="arrow-up-right" size={14}/></a>
          </aside>}
        </section>
        <div className="cb-explore-mobile-switch" role="group" aria-label="Visualizzazione">
          <button type="button" aria-pressed={mobileTab==='list'} onClick={()=>setMobileTab('list')}>Elenco</button>
          <button type="button" aria-pressed={mobileTab==='map'} onClick={()=>setMobileTab('map')}>Mappa</button>
        </div>
      </main>
    </div>
    <SiteFooter/>
  </div>;
}
