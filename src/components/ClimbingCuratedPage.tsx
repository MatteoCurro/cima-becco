import {useEffect,useMemo,useState} from 'react';
import {loadCuratedClimbing,type CuratedClimbingCatalog,type CuratedClimbingRow} from '../lib/climbingCurated';
import {usePageTitle} from '../lib/pageTitle';
import {SiteHeader,SiteFooter} from './SiteChrome';
import {ExploreNavigation} from './ExploreNavigation';
import {AlpineAtlasMap,type NaturalMapPoint} from './AlpineAtlasMap';
import {ClimbingCuratedDossier} from './ClimbingCuratedDossier';
import {buildClimbingPermalinks} from '../lib/climbingPermalinks.mjs';
import {loadApprovedTopos,type ApprovedTopoCatalog} from '../lib/climbingPhotoTopos';
import {loadClimbingRouteGeo,type VerifiedClimbingRouteGeoCatalog} from '../lib/climbingRouteGeo';
import './climbingCurated.css';

const count=(n:number)=>n.toLocaleString('it-IT');

const searchText=(x:CuratedClimbingRow)=>x.name.toLocaleLowerCase('it-IT');

export function ClimbingCuratedPage(){
  const [catalog,setCatalog]=useState<CuratedClimbingCatalog|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState<string|null>(null);
  const [search,setSearch]=useState('');
  const [expanded,setExpanded]=useState<string|null>(null);
  const [routeLimit,setRouteLimit]=useState(80);
  const [topos,setTopos]=useState<ApprovedTopoCatalog|null>(null);
  const [routeGeo,setRouteGeo]=useState<VerifiedClimbingRouteGeoCatalog|null>(null);
  const params=new URLSearchParams(window.location.search);
  const requested=params.get('record');
  const legacy=params.has('via')||params.has('luogo');

  useEffect(()=>{
    let mounted=true;
    loadCuratedClimbing().then(data=>{if(mounted)setCatalog(data);})
      .catch(()=>{if(mounted)setError('Il catalogo verificato non è disponibile. Nessun record provvisorio viene mostrato in sostituzione.');})
      .finally(()=>{if(mounted)setLoading(false);});
    return()=>{mounted=false;};
  },[]);
  useEffect(()=>{
    let mounted=true;
    void loadApprovedTopos().then(data=>{if(mounted)setTopos(data);})
      .catch(()=>{if(mounted)setTopos(null);});
    return()=>{mounted=false;};
  },[]);
  useEffect(()=>{
    let active=true;
    void loadClimbingRouteGeo().then(result=>{if(active)setRouteGeo(result);})
      .catch(()=>{if(active)setRouteGeo(null);});
    return()=>{active=false;};
  },[]);
  const rows=catalog?.records??[];
  const byId=useMemo(()=>new Map(rows.map(r=>[r.id,r])),[rows]);
  const links=useMemo(()=>buildClimbingPermalinks(rows),[rows]);
  const href=(id:string)=>links.byRecord.get(id)?.path||'/falesie/';
  const sites=useMemo(()=>rows.filter(r=>r.kind==='site'),[rows]);
  const routes=useMemo(()=>rows.filter(r=>r.kind==='route'),[rows]);
  const descendants=useMemo(()=>{
    const memo=new Map<string,string>();
    function siteId(row:CuratedClimbingRow):string{
      if(row.kind==='site')return row.id;
      const cached=memo.get(row.id);if(cached)return cached;
      let current=row.parentId;const seen=new Set<string>();
      while(current&&!seen.has(current)){
        seen.add(current);
        const ancestor=byId.get(current);
        if(!ancestor)break;
        if(ancestor.kind==='site'){memo.set(row.id,ancestor.id);return ancestor.id;}
        current=ancestor.parentId;
      }
      return '';
    }
    return new Map(rows.map(row=>[row.id,siteId(row)]));
  },[rows,byId]);
  const needle=search.trim().toLocaleLowerCase('it-IT');
  const filteredRoutes=useMemo(()=>routes.filter(r=>
    !needle||searchText(r).includes(needle)||
    (r.parentId?searchText(byId.get(r.parentId)??r).includes(needle):false)),[routes,needle,byId]);
  const path=window.location.pathname.replace(/\/{2,}/g,'/');
  const pathEntry=links.byPath.get(path);
  const selected=requested?byId.get(requested):pathEntry?byId.get(pathEntry.id):undefined;
  usePageTitle(selected?selected.name+' · Cima Becco':'Falesie, settori e vie · Cima Becco');
  useEffect(()=>{
    if(requested&&selected&&links.byRecord.has(selected.id))
      window.history.replaceState(null,'',href(selected.id));
  },[requested,selected?.id,links]);
  const sitePoints=useMemo<NaturalMapPoint[]>(()=>sites.flatMap(site=>site.point
    ?[{slug:site.id,name:site.name,lat:site.point.lat,lng:site.point.lon,subtype:'crag'}]
    :[]),[sites]);
  if(selected)return <div className="cb-curated-page"><SiteHeader sticky/>
    <ExploreNavigation active="falesie"/>
    <ClimbingCuratedDossier catalog={catalog!} selected={selected} links={links}
      topos={topos} routeGeo={routeGeo}/>
  </div>;
  return <div className="cb-curated-page">
    <SiteHeader sticky/>
    <ExploreNavigation active="falesie"/>
    <main className="cb-curated-shell">
      <header className="cb-curated-hero">
        <span className="cb-curated-kicker">ATLANTE / ARRAMPICATA</span>
        <h1>Falesie, settori e vie</h1>
        <p>Luoghi e vie identificati nelle fonti, organizzati per gerarchia reale. Le posizioni dei settori sono indicate solo quando documentate: il punto della falesia non è un attacco o un accesso verificato.</p>
      </header>
      {loading&&<p role="status">Caricamento delle schede verificate…</p>}
      {error&&<div className="cb-curated-empty" role="status">{error}</div>}
      {!loading&&!error&&catalog&&<>
        <div className="cb-curated-stats">
          <span><strong>{count(catalog.counts.site??0)}</strong> Falesie identificate</span>
          <span><strong>{count((catalog.counts.sector??0)+(catalog.counts.subsector??0))}</strong> Settori censiti</span>
          <span><strong>{count(catalog.counts.route??0)}</strong> Vie identificate</span>
        </div>
        {(legacy||(requested&&!selected))&&<div className="cb-curated-empty" role="status">
          Questa vecchia scheda non è ancora inclusa nel catalogo verificato. Il dato sorgente è conservato per la riconciliazione, ma non viene presentato come una falesia o una via confermata.
        </div>}
        <div className="cb-curated-layout">
          <section className="cb-curated-list" aria-label="Falesie e vie pubblicate">
            <label className="cb-curated-search">
              Cerca tra le vie verificate
              <input type="search" placeholder="Nome via o settore…" value={search}
                onChange={event=>{setSearch(event.target.value);setRouteLimit(80);}}/>
            </label>
            {sites.map(site=>{
              const sectors=rows.filter(r=>(r.kind==='sector'||r.kind==='subsector')&&descendants.get(r.id)===site.id);
              const siteRoutes=filteredRoutes.filter(r=>descendants.get(r.id)===site.id);
              if(needle&&!searchText(site).includes(needle)&&!siteRoutes.length&&
                 !sectors.some(r=>searchText(r).includes(needle)))return null;
              return <article className="cb-curated-site" key={site.id}>
                <div className="cb-curated-site-head"><span>FALESIA · G1</span><h2><a href={href(site.id)}>{site.name}</a></h2>
                  <p>{count(sectors.length)} settori · {count(routes.filter(r=>descendants.get(r.id)===site.id).length)} vie individuali</p>
                  {site.rockTypeReported&&<p className="cb-curated-rock"><strong>Roccia:</strong> {site.rockTypeReported}</p>}
                </div>
                <h3>Settori</h3>
                <div className="cb-curated-sectors">
                  {sectors.map(sector=>{
                    const sectorRoutes=siteRoutes.filter(r=>r.parentId===sector.id);
                    const allCount=routes.filter(r=>r.parentId===sector.id).length;
                    const opened=expanded===sector.id||Boolean(needle&&sectorRoutes.length);
                    return <section key={sector.id} className="cb-curated-sector">
                      <button type="button" aria-expanded={opened}
                        onClick={()=>setExpanded(current=>current===sector.id?null:sector.id)}>
                        <strong>{sector.name}</strong><span>{count(allCount)} vie · {opened?'−':'+'}</span>
                      </button>
                      {sector.point?.role==='site_reference_not_sector'&&
                        <small>Posizione settore non censita; riferimento cartografico alla falesia madre</small>}
                      {opened&&<ul>{sectorRoutes.slice(0,routeLimit).map(route=>
                        <li key={route.id}><a href={href(route.id)}>{route.name}</a>
                          <span>{route.gradeReported??'Grado non censito'}
                            {route.lengthReportedM!=null&&<> · {route.lengthReportedM} m</>}
                            {route.boltsCountReported!=null&&<> · {route.boltsCountReported} spit</>}
                          </span></li>)}
                        {sectorRoutes.length>routeLimit&&<li><button type="button"
                          onClick={()=>setRouteLimit(n=>n+80)}>Mostra altre vie</button></li>}
                      </ul>}
                    </section>;
                  })}
                </div>
                {siteRoutes.filter(r=>r.parentId===site.id).length>0&&<div className="cb-curated-direct-routes">
                  <h3>Vie collegate direttamente alla falesia</h3>
                  <ul>{siteRoutes.filter(r=>r.parentId===site.id).slice(0,routeLimit).map(route=><li key={route.id}>
                    <a href={href(route.id)}>{route.name}</a> · {route.gradeReported??'grado non censito'}
                    {route.lengthReportedM!=null&&<> · {route.lengthReportedM} m</>}
                    {route.boltsCountReported!=null&&<> · {route.boltsCountReported} spit</>}
                  </li>)}</ul>
                </div>}
              </article>;
            })}
            {filteredRoutes.length===0&&<p className="cb-curated-empty">Nessuna via corrisponde alla ricerca.</p>}
            <p className="cb-curated-credits">I gradi provengono dalla fonte e non costituiscono una valutazione della sicurezza. I crediti sono raccolti nella pagina <a href={import.meta.env.BASE_URL+'fonti-e-crediti/'}>Fonti e crediti</a>. Le schede con dati incerti rimangono escluse dal catalogo.</p>
          </section>
          <section className="cb-curated-map" aria-label="Mappa delle falesie">
            <h2>Mappa delle falesie</h2>
            <p>Solo punti del sito documentati. Nessuna posizione di settore o attacco ricostruita.</p>
            <AlpineAtlasMap places={[]} kind="borgo" naturalPoints={sitePoints}
              height="480px" caption="Punti della fonte, non accessi verificati"/>
          </section>
        </div>
      </>}
    </main>
    <SiteFooter/>
  </div>;
}
