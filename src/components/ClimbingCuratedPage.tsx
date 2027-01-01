import {useEffect,useMemo,useState} from 'react';
import {loadCuratedClimbing,type CuratedClimbingCatalog,type CuratedClimbingRow} from '../lib/climbingCurated';
import {usePageTitle} from '../lib/pageTitle';
import {SiteHeader,SiteFooter} from './SiteChrome';
import {ExploreNavigation} from './ExploreNavigation';
import {AlpineAtlasMap,type NaturalMapPoint} from './AlpineAtlasMap';
import {ClimbingCuratedDossier} from './ClimbingCuratedDossier';
import {ClimbingContributionPanel} from './ClimbingContributionPanel';
import {ClimbingCommunityDossier} from './ClimbingCommunityDossier';
import {readClimbingCommunitySites,type ClimbingState} from '../lib/climbingContributions';
import {AuthModal} from './AuthModal';
import {buildClimbingPermalinks} from '../lib/climbingPermalinks.mjs';
import {loadApprovedTopos,commonsPhotoSrc,type ApprovedTopoCatalog} from '../lib/climbingPhotoTopos';
import {loadClimbingRouteGeo,type VerifiedClimbingRouteGeoCatalog} from '../lib/climbingRouteGeo';
import {loadClimbingApproaches,type ClimbingApproachesCatalog} from '../lib/climbingApproachGeometry';
import {loadAlpinePlaces,type AlpinePlace} from '../lib/alpinePlaces';
import {straightLineKm} from '../lib/nearbyAtlas';
import {climbingGradeBucketKey,gradeDistributionByScale} from '../lib/climbingDossierMetrics';
import type {ClimbingDuplicateSubject} from '../lib/climbingDuplicateCheck';
import {FaIcon} from './FaIcon';
import {ClimbingIndexV1} from './ClimbingIndexV1';
import {ClimbingVectorCover} from './ClimbingVectorCover';
import {CommunityCragThumbnail} from './CommunityCragThumbnail';
import {loadApprovedClimbingCovers,coverSrc,type ApprovedClimbingCover,type ApprovedClimbingCovers} from '../lib/climbingCoverPhotos';
import './climbingCurated.css';

// A stable empty source: the shared map must not reframe on highlight-only renders.
const NO_CURATED_MAP_PLACES:AlpinePlace[]=[];
const count=(n:number)=>n.toLocaleString('it-IT');

const searchText=(x:CuratedClimbingRow)=>x.name.toLocaleLowerCase('it-IT');

export function ClimbingCuratedPage(){
  const [catalog,setCatalog]=useState<CuratedClimbingCatalog|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState<string|null>(null);
  const [search,setSearch]=useState('');
  const [facet,setFacet]=useState<'all'|'photo'|'grade'|'rock'>('all');
  const [order,setOrder]=useState<'name'|'routes'>('name');
  const [gradeScope,setGradeScope]=useState('all');
  const [localities,setLocalities]=useState<AlpinePlace[]>([]);
  const [siteLimit,setSiteLimit]=useState(16);
  const [topos,setTopos]=useState<ApprovedTopoCatalog|null>(null);
  const [covers,setCovers]=useState<ApprovedClimbingCovers|null>(null);
  const [editorialCoverLookup,setEditorialCoverLookup]=useState<Record<string,{url:string}>>({});
  const base=import.meta.env.BASE_URL;
  const [routeGeo,setRouteGeo]=useState<VerifiedClimbingRouteGeoCatalog|null>(null);
  const [approaches,setApproaches]=useState<ClimbingApproachesCatalog|null>(null);
  const [communitySites,setCommunitySites]=useState<ClimbingState[]>([]);
  const [communityLoaded,setCommunityLoaded]=useState(false);
  const [communityPickEnabled,setCommunityPickEnabled]=useState(false);
  const [communityPick,setCommunityPick]=useState<{lat:number;lng:number}|null>(null);
  const [communityAuthOpen,setCommunityAuthOpen]=useState(false);
  const [hoveredSiteId,setHoveredSiteId]=useState<string|null>(null);
  useEffect(()=>{
    let active=true;
    void readClimbingCommunitySites().then(data=>{if(active)setCommunitySites(data);})
      .catch(()=>{}).finally(()=>{if(active)setCommunityLoaded(true);});
    return()=>{active=false;};
  },[]);
  useEffect(()=>{
    let active=true;
    void loadApprovedClimbingCovers().then(data=>{if(active)setCovers(data);}).catch(()=>{});
    return()=>{active=false;};
  },[]);
  useEffect(()=>{
    let active=true;
    void fetch(base+'data/atlas/editorial-location-covers-v1.json').then(r=>r.ok?r.json():null).then(doc=>{
      if(active&&doc?.version===1&&doc.covers&&typeof doc.covers==='object'&&!Array.isArray(doc.covers))setEditorialCoverLookup(doc.covers);
    }).catch(()=>{});
    return()=>{active=false;};
  },[base]);
  useEffect(()=>{
    let active=true;
    void loadAlpinePlaces().then(dataset=>{
      if(active)setLocalities(dataset.places.filter(place=>place.kind==='borgo'));
    }).catch(()=>{});
    return()=>{active=false;};
  },[]);
  const params=new URLSearchParams(window.location.search);
  const requested=params.get('record');
  const requestedCommunity=params.get('community');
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
  useEffect(()=>{
    let live=true;
    void loadClimbingApproaches().then(data=>{if(live)setApproaches(data);})
      .catch(()=>{if(live)setApproaches(null);});
    return()=>{live=false;};
  },[]);
  const rows=catalog?.records??[];
  const byId=useMemo(()=>new Map(rows.map(r=>[r.id,r])),[rows]);
  const links=useMemo(()=>buildClimbingPermalinks(rows),[rows]);
  // One identity index for the editor: public G1 plus already-reviewed community.
  // Never include tentative G0 identities in duplicate suggestions.
  const duplicateSubjects=useMemo<ClimbingDuplicateSubject[]>(()=>[
    ...rows.map(row=>({
      id:row.id,kind:row.kind,name:row.name,parentId:row.parentId,
      point:row.point&&(row.kind==='site'||row.point.role!=='site_reference_not_sector')
        ?{lat:row.point.lat,lng:row.point.lon}:null,
      href:links.byRecord.get(row.id)?.path,
    })),
    ...communitySites.map(site=>({
      id:site.entity_id,kind:site.entity_kind,name:String(site.facts.name??''),
      parentId:typeof site.facts.parentId==='string'?site.facts.parentId:null,
      point:typeof site.facts.latitude==='number'&&typeof site.facts.longitude==='number'
        ?{lat:site.facts.latitude,lng:site.facts.longitude}:null,
      href:'/falesie/?community='+encodeURIComponent(site.entity_id),
    })),
  ],[rows,links,communitySites]);
  const href=(id:string)=>links.byRecord.get(id)?.path||'/falesie/';
  const sites=useMemo(()=>rows.filter(r=>r.kind==='site'),[rows]);
  const routes=useMemo(()=>rows.filter(r=>r.kind==='route'),[rows]);
  const gradeBuckets=useMemo(()=>gradeDistributionByScale(routes),[routes]);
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
  // Group once: the original full-list rendering scanned every route per site.
  const routesBySite=useMemo(()=>{
    const grouped=new Map<string,CuratedClimbingRow[]>();
    for(const r of routes){const id=descendants.get(r.id);if(!id)continue;
      const group=grouped.get(id)??[];group.push(r);grouped.set(id,group);}
    return grouped;
  },[routes,descendants]);
  const gradeSiteIds=useMemo(()=>new Set(routes
    .filter(r=>climbingGradeBucketKey(r.gradeReported,r.gradeSystemReported)===gradeScope)
    .map(r=>descendants.get(r.id)).filter(Boolean)),[routes,descendants,gradeScope]);
  const filteredBySite=useMemo(()=>{
    const grouped=new Map<string,CuratedClimbingRow[]>();
    for(const r of filteredRoutes){const id=descendants.get(r.id);if(!id)continue;
      const group=grouped.get(id)??[];group.push(r);grouped.set(id,group);}
    return grouped;
  },[filteredRoutes,descendants]);
  const sectorsBySite=useMemo(()=>{
    const grouped=new Map<string,CuratedClimbingRow[]>();
    for(const r of rows){if(r.kind!=='sector'&&r.kind!=='subsector')continue;
      const id=descendants.get(r.id);if(!id)continue;
      const group=grouped.get(id)??[];group.push(r);grouped.set(id,group);}
    return grouped;
  },[rows,descendants]);
  const photoBySite=useMemo(()=>{
    const grouped=new Map<string,ApprovedTopoCatalog['photos'][number]>();
    for(const photo of topos?.photos??[]){
      const id=descendants.get(photo.routes[0]?.curatedRouteId??'');
      if(id&&!grouped.has(id))grouped.set(id,photo);
    }
    return grouped;
  },[topos,descendants]);
  // Explicit cover approvals only; a reviewed topo anchors images to stable G1 identities.
  // Never pick the nearest photograph merely from a geotag.
  const coverBySite=useMemo(()=>{
    const map=new Map<string,ApprovedClimbingCover>();
    const bySlug=new Map(sites.map(site=>[links.byRecord.get(site.id)?.slug,site.id]));
    for(const cover of covers?.photos??[]){
      let siteId:string|undefined;
      if(cover.anchorTopoFile){
        const anchorPhoto=topos?.photos.find(p=>p.commonsFile===cover.anchorTopoFile);
        siteId=anchorPhoto?descendants.get(anchorPhoto.routes[0]?.curatedRouteId??''):undefined;
      }else siteId=bySlug.get(cover.siteSlug);
      if(siteId)map.set(siteId,cover);
    }
    return map;
  },[covers,topos,sites,links,descendants]);
  // Reuse the published exact-cover lookup. Native covers/topos always win.
  const editorialCoverBySite=useMemo(()=>{
    const map=new Map<string,string>();
    for(const site of sites){
      if(coverBySite.has(site.id)||photoBySite.has(site.id))continue;
      const path=links.byRecord.get(site.id)?.path;
      const url=path&&editorialCoverLookup[path]?.url;
      if(typeof url==='string'&&/^\/media\/atlas-editorial\/[a-f0-9]{64}\.(jpg|png|webp)$/.test(url))map.set(site.id,base+url.slice(1));
    }
    return map;
  },[sites,links,coverBySite,photoBySite,editorialCoverLookup,base]);
  const nearbyTown=useMemo(()=>{
    const result=new Map<string,AlpinePlace>();
    for(const site of sites){
      if(!site.point)continue;
      let closest:AlpinePlace|undefined;
      let km=25;
      for(const town of localities){
        if(Math.abs(town.lat-site.point.lat)>.3||
           Math.abs(town.lng-site.point.lon)>.4)continue;
        const distance=straightLineKm({lat:site.point.lat,lng:site.point.lon},town);
        if(distance<km){closest=town;km=distance;}
      }
      if(closest)result.set(site.id,closest);
    }
    return result;
  },[sites,localities]);
  const filteredSites=useMemo(()=>sites.filter(site=>{
    const routeGroup=routesBySite.get(site.id)??[];
    const matched=!needle||searchText(site).includes(needle)||
      (filteredBySite.get(site.id)?.length??0)>0||
      (sectorsBySite.get(site.id)??[]).some(sector=>searchText(sector).includes(needle))||
      (nearbyTown.get(site.id)?.name.toLocaleLowerCase('it-IT').includes(needle)??false);
    if(!matched)return false;
    if(gradeScope!=='all'&&!gradeSiteIds.has(site.id))return false;
    if(facet==='photo')return photoBySite.has(site.id)||coverBySite.has(site.id)||editorialCoverBySite.has(site.id);
    if(facet==='grade')return routeGroup.some(r=>Boolean(r.gradeReported));
    if(facet==='rock')return Boolean(site.rockTypeReported);
    return true;
  }).sort((a,b)=>order==='routes'
      ?(routesBySite.get(b.id)?.length??0)-(routesBySite.get(a.id)?.length??0)||
         a.name.localeCompare(b.name,'it-IT')
      :a.name.localeCompare(b.name,'it-IT')),[sites,needle,filteredBySite,
        sectorsBySite,nearbyTown,facet,photoBySite,coverBySite,editorialCoverBySite,routesBySite,order,
        gradeScope,gradeSiteIds]);
  const visibleSites=filteredSites.slice(0,siteLimit);
  const path=window.location.pathname.replace(/\/{2,}/g,'/');
  const pathEntry=links.byPath.get(path);
  const selected=requested?byId.get(requested):pathEntry?byId.get(pathEntry.id):undefined;
  const communitySelected=requestedCommunity
    ?communitySites.find(site=>site.entity_id===requestedCommunity):undefined;
  usePageTitle(selected?selected.name+' · Cima Becco':
    communitySelected?String(communitySelected.facts.name||'Falesia community')+' · Cima Becco':
    'Falesie, settori e vie · Cima Becco');
  useEffect(()=>{
    if(requested&&selected&&links.byRecord.has(selected.id))
      window.history.replaceState(null,'',href(selected.id));
  },[requested,selected?.id,links]);
  const sitePoints=useMemo<NaturalMapPoint[]>(()=>filteredSites.flatMap(site=>site.point
    ?[{slug:site.id,name:site.name,lat:site.point.lat,lng:site.point.lon,subtype:'crag'}]
    :[]),[filteredSites]);
  const communityVisible=useMemo(()=>communitySites.filter(site=>
    (facet==='all'||facet==='rock'&&Boolean(site.facts.rockTypeReported))&&
    (!needle||String(site.facts.name||'').toLocaleLowerCase('it-IT').includes(needle))),
    [communitySites,facet,needle]);
  const communityPoints=useMemo<NaturalMapPoint[]>(()=>communityVisible.flatMap(site=>
    typeof site.facts.latitude==='number'&&typeof site.facts.longitude==='number'
      ?[{slug:site.entity_id,name:String(site.facts.name||'Falesia community'),
         lat:site.facts.latitude,lng:site.facts.longitude,subtype:'crag'}]:[]
  ),[communityVisible]);
  // Passing a freshly spread array to the map on every hover re-ran its
  // fitBounds effect, resetting a user-controlled zoom. Only real changes to
  // the filtered results or to the editor's draft location can reframe it.
  const mapPoints=useMemo<NaturalMapPoint[]>(()=>[
    ...sitePoints,...communityPoints,
    ...(communityPick?[{slug:'community-draft-coordinate',name:'Punto scelto (da verificare)',
      lat:communityPick.lat,lng:communityPick.lng,subtype:'draft'}]:[]),
  ],[sitePoints,communityPoints,communityPick]);
  // Condivide i filtri con l'indice esistente; nessun secondo catalogo.
  const filterToolbar = (
    <div className="cb-curated-tools">
                  <label className="cb-curated-search">
                    Cerca falesia, settore, via o località
                    <input type="search" placeholder="Cerca nell'atlante…" value={search}
                      onChange={event=>{setSearch(event.target.value);setSiteLimit(16);}}/>
                  </label>
                  <div className="cb-curated-filters" role="group" aria-label="Filtri falesie">
                    {([
                      ['all','Tutte'],['photo','Con foto delle vie'],
                      ['grade','Vie con grado'],['rock','Roccia censita'],
                    ] as const).map(([id,label])=><button type="button" key={id}
                      aria-pressed={facet===id}
                      onClick={()=>{setFacet(id);setSiteLimit(16);}}>{label}</button>)}
                  </div>
                  <label className="cb-curated-sort">Grado originale
                    <select value={gradeScope} onChange={event=>{
                      setGradeScope(event.target.value);setSiteLimit(16);
                    }} aria-label="Filtra falesie per grado originale e scala">
                      <option value="all">Tutti i gradi</option>
                      {gradeBuckets.map(b=><option key={b.key} value={b.key}>
                        {b.grade} · {b.scaleLabel} ({b.count})
                      </option>)}
                    </select>
                  </label>
                  <label className="cb-curated-sort">Ordina
                    <select value={order} onChange={e=>{setOrder(e.target.value as 'name'|'routes');setSiteLimit(16);}}>
                      <option value="name">Nome A–Z</option><option value="routes">Numero vie</option>
                    </select>
                  </label>
                </div>
  );
  const v1Enabled = typeof document !== 'undefined' &&
    document.documentElement.classList.contains('cb-cimabecco-v1');
  const v1Items = [
    ...visibleSites.map(site => {
      const topo = photoBySite.get(site.id);
      const cover = coverBySite.get(site.id);
      const src = cover ? coverSrc(cover, 480) : topo ? commonsPhotoSrc(topo.commonsFile, 480) : editorialCoverBySite.get(site.id)??null;
      const town = nearbyTown.get(site.id);
      return {
        id: site.id, href: href(site.id), title: site.name, eyebrow: 'FALESIA VERIFICATA',
        summary: town ? 'Nei dintorni di ' + town.name : undefined,
        facts: [
          count((sectorsBySite.get(site.id) ?? []).length) + ' settori',
          count((routesBySite.get(site.id) ?? []).length) + ' vie',
          ...(site.rockTypeReported ? [site.rockTypeReported] : []),
        ],
        cover: src ? {
          src, alt: cover?.role === 'local-rock-context'
            ? 'Parete nei dintorni: ' + cover.depicted
            : 'Fotografia documentata della falesia ' + site.name,
        } : undefined,
      };
    }),
    ...communityVisible.map(site => ({
      id: site.entity_id, href: '/falesie/?community=' + encodeURIComponent(site.entity_id),
      title: String(site.facts.name ?? 'Falesia community'),
      eyebrow: 'FALESIA COMMUNITY · V' + site.version,
      summary: 'Contenuto community non verificato automaticamente',
      facts: [] as string[],
    })),
  ];
  if (v1Enabled && !selected && !communitySelected && !requestedCommunity) return (
    <>
    <ClimbingIndexV1
      items={v1Items} totalFiltered={filteredSites.length + communityVisible.length}
      filters={filterToolbar} communityQuery={search}
      selectedId={hoveredSiteId} onHighlight={setHoveredSiteId}
      onLoadMore={siteLimit < filteredSites.length ? () => setSiteLimit(n => n + 16) : undefined}
      remainingCount={Math.max(0, filteredSites.length - siteLimit)}
      status={<>
        {loading && <p role="status">Caricamento delle schede verificate…</p>}
        {error && <p role="status">{error}</p>}
        {(legacy || (requested && !selected)) && <p role="status">
          La scheda non è ancora disponibile nel catalogo.
        </p>}
      </>}
      afterList={<ClimbingContributionPanel selected={null} mapPicked={communityPick} quickCreate={params.get('contribuisci')==='site'?{kind:'site',nonce:1}:null}
        duplicateSubjects={duplicateSubjects}
        onPickModeChange={setCommunityPickEnabled}
        onSignIn={() => setCommunityAuthOpen(true)}/>}
      map={<AlpineAtlasMap places={NO_CURATED_MAP_PLACES} kind="borgo"
        naturalPoints={mapPoints}
        highlightedNaturalSlug={hoveredSiteId} onNaturalHover={setHoveredSiteId}
        initialBasemap="topo" pitch={0}
        onCoordinatePick={communityPickEnabled ? point => {
          setCommunityPick(point); setCommunityPickEnabled(false);
        } : undefined}
        onNaturalSelect={point => {
          if (communityPickEnabled || point.slug === 'community-draft-coordinate') return;
          if (point.slug.startsWith('community:site:')) {
            window.location.assign('/falesie/?community=' + encodeURIComponent(point.slug));
            return;
          }
          const url = links.byRecord.get(point.slug)?.path;
          if (url) window.location.assign(url);
        }}
        height="100%" caption="Posizioni documentate delle falesie, non accessi verificati"/>}
    />
    {communityAuthOpen && <AuthModal onClose={() => setCommunityAuthOpen(false)}/>}
    </>
  );
  if(selected)return <div className="cb-curated-page">
    {!v1Enabled&&<><SiteHeader sticky/><ExploreNavigation active="falesie"/></>}
    <ClimbingCuratedDossier catalog={catalog!} selected={selected} links={links}
      topos={topos} routeGeo={routeGeo} approaches={approaches}
      cover={coverBySite.get(links.byRecord.get(selected.id)?.siteId??'')}/>
  </div>;
  if(communitySelected)return <div className="cb-curated-page">
    <ClimbingCommunityDossier state={communitySelected}/>
  </div>;
  if(requestedCommunity)return <div className="cb-curated-page">
    <SiteHeader sticky/><ExploreNavigation active="falesie"/>
    <main className="cb-curated-shell" role="status">
      {communityLoaded?'La falesia community non è pubblicata o non esiste.':'Caricamento della scheda community…'}
      {' '}<a href="/falesie/">Torna alle falesie</a>
    </main>
  </div>;
  return <div className="cb-curated-page">
    <SiteHeader sticky/>
    <ExploreNavigation active="falesie"/>
    <main className="cb-curated-shell">
      <header className="cb-curated-hero">
        <span className="cb-curated-kicker">ATLANTE / ARRAMPICATA</span>
        <h1>Falesie</h1>
        <p>Esplora le pareti censite, confronta settori e vie disponibili e apri le schede per scoprire ogni linea. I punti in mappa indicano le falesie, non gli accessi.</p>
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
          <section className="cb-curated-list" aria-label="Falesie pubblicate">
            {filterToolbar}
            <ClimbingContributionPanel selected={null} mapPicked={communityPick} quickCreate={params.get('contribuisci')==='site'?{kind:'site',nonce:1}:null}
              duplicateSubjects={duplicateSubjects}
              onPickModeChange={setCommunityPickEnabled}
              onSignIn={()=>setCommunityAuthOpen(true)}/>
            <p className="cb-curated-result-count" role="status">{count(visibleSites.length)} di {count(filteredSites.length)} falesie</p>
            {visibleSites.map(site=>{
              const sitePhoto=photoBySite.get(site.id);
              const cover=coverBySite.get(site.id);
              const coverUrl=cover?coverSrc(cover,480):sitePhoto?commonsPhotoSrc(sitePhoto.commonsFile,480):editorialCoverBySite.get(site.id)??null;
              const town=nearbyTown.get(site.id);
              const sectors=sectorsBySite.get(site.id)??[];
              const routeCount=(routesBySite.get(site.id)??[]).length;
              return <article className={'cb-curated-site'+(hoveredSiteId===site.id?' is-map-focused':'')}
                key={site.id}
                onMouseEnter={()=>setHoveredSiteId(site.id)}
                onMouseLeave={()=>setHoveredSiteId(null)}>
                <a className="cb-curated-card-link" href={href(site.id)}
                  onFocus={()=>setHoveredSiteId(site.id)}
                  onBlur={()=>setHoveredSiteId(null)}>
                  <div className="cb-curated-site-head">
                    <span>FALESIA</span>
                    <h2>{site.name}</h2>
                    {town&&<p className="cb-curated-locality"><FaIcon name="location-dot" size={12}/>
                      Nei dintorni di {town.name}{town.administrativeHierarchy?.region&&<> · {town.administrativeHierarchy.region}</>}</p>}
                    <p className="cb-curated-site-counts">
                      <span>{count(sectors.length)} settori</span><span>{count(routeCount)} vie</span>
                    </p>
                    {site.rockTypeReported&&<p className="cb-curated-rock">{site.rockTypeReported}</p>}
                  </div>
                  <div className={'cb-curated-site-photo'+(!coverUrl?' is-placeholder':'')}>
                    <CommunityCragThumbnail siteId={site.id} fallback={coverUrl?<><img src={coverUrl} loading="lazy" decoding="async" alt={cover?.role==='local-rock-context'?'Pareti nei dintorni: '+cover.depicted:'Fotografia della parete di '+site.name} onError={e=>{e.currentTarget.style.display='none';}}/><span className="cb-curated-photo-badge">{cover?.role==='local-rock-context'?'Parete nei dintorni':(cover||editorialCoverBySite.has(site.id))?'Foto della falesia':'Foto vie'}</span></>:<ClimbingVectorCover/>}/>
                  </div>
                </a>
              </article>;
            })}
            {communityVisible.length>0&&<section aria-label="Falesie community revisionate" className="cb-curated-community-sites">
              <h2>Nuove falesie dalla community <span>{count(communityVisible.length)}</span></h2>
              <p>Proposte della community revisionate.</p>
              {communityVisible.map(site=><article key={site.entity_id}
                className={'cb-curated-site'+(hoveredSiteId===site.entity_id?' is-map-focused':'')}
                onMouseEnter={()=>setHoveredSiteId(site.entity_id)}
                onMouseLeave={()=>setHoveredSiteId(null)}>
                <a className="cb-curated-card-link"
                  onFocus={()=>setHoveredSiteId(site.entity_id)} onBlur={()=>setHoveredSiteId(null)}
                  href={'/falesie/?community='+encodeURIComponent(site.entity_id)}>
                  <div className="cb-curated-site-head"><span>FALESIA COMMUNITY · V{site.version}</span>
                    <h2>{String(site.facts.name||'Nuova falesia')}</h2>
                    <p className="cb-curated-locality">Scheda revisionata · Apri dettagli e mappa</p>
                  </div>
                  <div className="cb-curated-site-photo is-placeholder"><CommunityCragThumbnail siteId={site.entity_id} fallback={<ClimbingVectorCover/>}/></div>
                </a>
              </article>)}
            </section>}
            {filteredSites.length===0&&!communityVisible.length&&<p className="cb-curated-empty">Nessuna falesia corrisponde ai filtri selezionati.</p>}
            {siteLimit<filteredSites.length&&<button className="cb-curated-loadmore" type="button"
              onClick={()=>setSiteLimit(n=>n+16)}>Carica altre falesie ({count(filteredSites.length-siteLimit)} rimanenti)</button>}
          </section>
          <section className="cb-curated-map" aria-label="Mappa delle falesie">
            <div className="cb-curated-map-head"><h2>Falesie sulla mappa</h2>
              <p>{count(filteredSites.length)} posizioni · clicca una falesia per aprire la scheda</p></div>
            <AlpineAtlasMap places={NO_CURATED_MAP_PLACES} kind="borgo"
              highlightedNaturalSlug={hoveredSiteId} onNaturalHover={setHoveredSiteId}
              naturalPoints={mapPoints}
              onCoordinatePick={communityPickEnabled?point=>{
                setCommunityPick(point);setCommunityPickEnabled(false);
              }:undefined}
              onNaturalSelect={point=>{
                if(communityPickEnabled||point.slug==='community-draft-coordinate')return;
                if(point.slug.startsWith('community:site:')){
                  window.location.assign('/falesie/?community='+encodeURIComponent(point.slug));
                  return;
                }
                const url=links.byRecord.get(point.slug)?.path;
                if(url)window.location.assign(url);}}
              height="min(79dvh, 830px)" caption="Posizioni documentate delle falesie, non accessi verificati"/>
          </section>
        </div>
      </>}
    </main>
    <SiteFooter/>
    {communityAuthOpen&&<AuthModal onClose={()=>setCommunityAuthOpen(false)}/>}
  </div>;
}
