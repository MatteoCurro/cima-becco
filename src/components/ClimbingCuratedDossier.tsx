import {useEffect,useMemo,useState} from 'react';
import type {CuratedClimbingRow} from '../lib/climbingCurated';
import type {AlpinePlace} from '../lib/alpinePlaces';
import {loadAlpinePlaces,alpinePlaceLink} from '../lib/alpinePlaces';
import {straightLineKm} from '../lib/nearbyAtlas';
import {DetailLayout,DetailMetrics,DetailSectionHeading} from './DetailPrimitives';
import {AlpineAtlasMap,type NaturalMapPoint} from './AlpineAtlasMap';
import {FaIcon} from './FaIcon';
import {ClimbingTechnicalIcon} from './ClimbingTechnicalIcon';
import {SiteHeader,SiteFooter} from './SiteChrome';
import {ExploreNavigation} from './ExploreNavigation';
import {
  GRADE_BANDS,climbingGradeBand,climbingGradeCounts,gradeAudience,
  gradeMatches,isClimbingDescendant,meanClimbingLength,climbingSectorEnvelope,
  type GradeFilter,
} from '../lib/climbingProfile';
import {climbingRecordPath} from '../lib/climbingPermalinks';
import './climbingCuratedDossier.css';

type NearbyPlace={place:AlpinePlace;km:number};
type Summit={id:string;slug:string;name:string;geo:{point:{lat:number;lng:number}}};
const fmt=(n:number)=>n.toLocaleString('it-IT');
const href=(r:CuratedClimbingRow)=>import.meta.env.BASE_URL+climbingRecordPath(r);
const useNearby=(site:CuratedClimbingRow)=>{
  const [places,setPlaces]=useState<NearbyPlace[]>([]);
  const [peaks,setPeaks]=useState<{name:string;slug:string;km:number}[]>([]);
  useEffect(()=>{
    let mounted=true;
    if(!site.point)return;
    const origin={lat:site.point.lat,lng:site.point.lon};
    void loadAlpinePlaces().then(result=>{
      if(!mounted)return;
      setPlaces(result.places.filter(p=>Number.isFinite(p.lat)&&Number.isFinite(p.lng))
        .map(place=>({place,km:straightLineKm(origin,place)}))
        .filter(r=>r.km<=15 && r.km>=0)
        .sort((a,b)=>a.km-b.km).slice(0,12));
    }).catch(()=>{});
    void fetch(import.meta.env.BASE_URL+'data/atlas/summits-v1.json')
      .then(r=>r.ok?r.json():null).then((doc:unknown)=>{
        if(!mounted||!doc||typeof doc!=='object')return;
        const d=doc as {releaseChannel?:string;isPublished?:boolean;entities?:Summit[]};
        if(d.releaseChannel!=='GEONAMES_SUMMITS_G2'||d.isPublished!==true||!Array.isArray(d.entities))return;
        setPeaks(d.entities.filter(p=>p&&p.geo?.point&&p.name&&p.slug)
          .map(p=>({...p,km:straightLineKm(origin,{lat:p.geo.point.lat,lng:p.geo.point.lng})}))
          .filter(p=>p.km<=15&&p.km>=0)
          .sort((a,b)=>a.km-b.km).slice(0,2)
          .map(p=>({name:p.name,slug:p.slug,km:p.km})));
      }).catch(()=>{});
    return()=>{mounted=false;};
  },[site]);
  return {places,peaks};
};
const gradeColor=(row:CuratedClimbingRow)=>{
  const band=climbingGradeBand(row);
  return GRADE_BANDS.find(b=>b.key===band)?.color??'#bcc6bc';
};
const routeDetail=(r:CuratedClimbingRow)=>[
  r.lengthReportedM!=null?{icon:'length' as const,label:r.lengthReportedM+' m',title:'Lunghezza documentata'}:null,
  r.boltsCountReported!=null?{icon:'bolts' as const,label:String(r.boltsCountReported)+' spit',title:'Numero di spit dichiarato, non rinvii consigliati'}:null,
  r.pitchesReported!=null?{icon:'pitches' as const,label:String(r.pitchesReported)+' tiri',title:'Numero di tiri dichiarato'}:null,
].filter((v):v is NonNullable<typeof v>=>v!==null);

export function ClimbingCuratedDossier({
  selected,site,records,byId,
}:{
  selected:CuratedClimbingRow;site:CuratedClimbingRow;records:CuratedClimbingRow[];
  byId:Map<string,CuratedClimbingRow>;
}){
  const [filter,setFilter]=useState<GradeFilter>('all');
  const [query,setQuery]=useState('');
  const [hovered,setHovered]=useState<string|null>(null);
  const [expanded,setExpanded]=useState<string[]>([]);
  const nearby=useNearby(site);
  const siteRoutes=useMemo(()=>records.filter(r=>r.kind==='route'&&
    isClimbingDescendant(r,site.id,byId)),[records,site.id,byId]);
  const allSectors=useMemo(()=>records.filter(r=>(r.kind==='sector'||r.kind==='subsector')&&
    isClimbingDescendant(r,site.id,byId)),[records,site.id,byId]);
  const scope=useMemo(()=>{
    if(selected.kind==='site')return siteRoutes;
    if(selected.kind==='route'){
      return siteRoutes.filter(r=>r.id===selected.id||
        r.parentId===selected.parentId);
    }
    return siteRoutes.filter(r=>isClimbingDescendant(r,selected.id,byId));
  },[siteRoutes,selected,byId]);
  const shown=useMemo(()=>scope.filter(r=>gradeMatches(r,filter)&&
    (!query||r.name.toLocaleLowerCase('it').includes(query.toLocaleLowerCase('it')))),
    [scope,query,filter]);
  const sectorRows=useMemo(()=>allSectors.filter(s=>
    (selected.kind==='site'||selected.kind==='route'||s.id===selected.id||isClimbingDescendant(s,selected.id,byId))&&
    ((filter==='all'&&!query)||shown.some(r=>isClimbingDescendant(r,s.id,byId)))),[allSectors,shown,selected,byId,filter,query]);
  const direct=shown.filter(r=>r.parentId===site.id);
  const counts=climbingGradeCounts(scope);
  const graded=Object.values(counts).reduce((a,b)=>a+b,0);
  const length=meanClimbingLength(siteRoutes);
  const nearestTown=nearby.places.find(p=>p.place.kind==='borgo');
  const rock=site.rockTypeReported;
  const intro=[
    site.name+' è una falesia con '+fmt(siteRoutes.length)+' vie e '+fmt(allSectors.length)+' settori censiti nel catalogo.',
    nearestTown?'Si trova nei pressi di '+nearestTown.place.name+' (circa '+nearestTown.km.toFixed(1).replace('.',',')+' km in linea d’aria).':'',
    nearby.peaks.length?'Tra le cime cartografate nei dintorni: '+nearby.peaks.map(p=>p.name).join(' e ')+'.':'',
    rock?'La roccia segnalata è '+rock+'.':'',
    length?'Le '+length.sample+' vie con lunghezza documentata misurano mediamente '+length.mean+' m.':'',
  ].filter(Boolean).join(' ');
  const sectorColors=useMemo(()=>new Map(allSectors.map((s,i)=>[s.id,
    'hsl('+Math.round((i*137.508)%360)+' 65% 44%)'])),[allSectors]);
  const mapPoints=useMemo<NaturalMapPoint[]>(()=>{
    const points:NaturalMapPoint[]=[];
    if(site.point)points.push({slug:site.id,name:site.name,lat:site.point.lat,lng:site.point.lon,subtype:'crag'});
    for(const sector of allSectors){
      if(!sector.point||sector.point.role==='site_reference_not_sector')continue;
      points.push({slug:sector.id,name:sector.name,lat:sector.point.lat,lng:sector.point.lon,subtype:'area'});
    }
    for(const route of siteRoutes){
      if(!route.point||route.point.role!=='route_source_point_not_verified_start')continue;
      const parent=route.parentId?byId.get(route.parentId):undefined;
      points.push({slug:route.id,name:route.name,lat:route.point.lat,lng:route.point.lon,
        subtype:'route',grade:route.gradeReported||'Grado non censito',sector:parent?.name||site.name});
    }
    return points;
  },[site,allSectors,siteRoutes,byId]);
  const mapAreas=useMemo(()=>allSectors.flatMap(s=>{
    const positions=siteRoutes.filter(r=>r.point?.role==='route_source_point_not_verified_start'&&
      isClimbingDescendant(r,s.id,byId))
      .map(r=>({lat:r.point!.lat,lon:r.point!.lon}));
    const shape=climbingSectorEnvelope(s.id,s.name,sectorColors.get(s.id)||'#439c8d',positions);
    return shape?[shape]:[];
  }),[allSectors,siteRoutes,sectorColors,byId]);
  const sitePoint=site.point;
  const focus=selected.point?.role==='route_source_point_not_verified_start'?selected.point:
    selected.point?.role!=='site_reference_not_sector'&&selected.point?selected.point:sitePoint;
  const focusName=(selected.kind==='route'&&selected.point?.role!=='route_source_point_not_verified_start')||
    selected.point?.role==='site_reference_not_sector'?site.name:selected.name;
  const countsMessage=graded===scope.length?'':'Distribuzione riferita a '+fmt(graded)+' vie con grado leggibile su '+fmt(scope.length)+' censite.';
  const selectedDetails=routeDetail(selected);
  const isRoute=selected.kind==='route';
  const displayedSectors=sectorRows;
  return <div className="cb-curated-dossier">
    <SiteHeader sticky/><ExploreNavigation active="falesie"/>
    <DetailLayout backHref={import.meta.env.BASE_URL+'falesie/'}
      backLabel="Tutte le falesie" sidebarLabel={'Mappa satellitare di '+site.name}
      sidebar={<div className="cb-curated-dossier-map">
        <div className="cb-curated-map-heading"><strong>{site.name}</strong><small>Mappa satellitare · punti documentati</small></div>
        <AlpineAtlasMap places={[]} kind="borgo" defaultBasemap="satellite"
          selectedPoint={focus?{lat:focus.lat,lng:focus.lon,name:focusName}:null}
          naturalPoints={mapPoints} naturalSectorEnvelopes={mapAreas}
          hoveredNaturalSlug={hovered|| (isRoute?selected.id:null)}
          fitNaturalPoints={true} height="min(76vh,790px)"
          caption={'Punti delle vie e settori di '+site.name}
          onNaturalSelect={item=>{const row=byId.get(item.slug);if(row)window.location.assign(href(row));}}/>
        <div className="cb-curated-map-legend">
          {allSectors.filter(s=>mapAreas.some(area=>area.slug===s.id)).map(s=>
            <span key={s.id}><i style={{background:sectorColors.get(s.id)}}/>{s.name}</span>)}
        </div>
        <p className="cb-curated-map-note">I contorni colorati sono involucri grafici approssimativi, non perimetri della parete. I punti delle vie identificano la geometria dichiarata dalla fonte, non necessariamente l’attacco. Dove mancano coordinate individuali le vie non sono posizionate artificialmente.</p>
      </div>}>
      <header className="cb-curated-dossier-hero">
        <span className="cb-curated-kicker">ATLANTE / FALESIE / {selected.kind==='site'?'FALESIA':isRoute?'VIA':'SETTORE'} · G1</span>
        {selected.id!==site.id&&<p className="cb-curated-parent"><a href={href(site)}>{site.name}</a>
          {selected.parentId&&byId.get(selected.parentId)?.id!==site.id&&<>
            {' · '}<a href={href(byId.get(selected.parentId)!)}>{byId.get(selected.parentId)?.name}</a>
          </>}</p>}
        <h1>{selected.name}</h1>
        <p>{isRoute
          ? 'Via censita nella falesia '+site.name+(selected.gradeReported?' con grado riportato '+selected.gradeReported:'; grado non censito')+'. I dati tecnici sono quelli effettivamente documentati.'
          :selected.kind==='site'?intro
          :'Settore della falesia '+site.name+' con '+fmt(scope.length)+' vie collegate nel catalogo. '+(rock?'Roccia della falesia: '+rock+'.':'')}</p>
        <DetailMetrics label="Dati riepilogativi arrampicata" items={[
          {label:'Vie censite',value:fmt(scope.length)},
          {label:'Settori',value:fmt(selected.kind==='site'?allSectors.length:displayedSectors.length)},
          ...(length&&selected.kind==='site'?[{label:'Lunghezza media (campione '+length.sample+')',value:length.mean+' m'}]:[]),
        ]}/>
      </header>
      {isRoute&&<section className="cb-curated-block">
        <DetailSectionHeading kicker="VIA" title="Informazioni tecniche"/>
        <p>Grado riportato: <span className="cb-curated-grade" style={{background:gradeColor(selected)}}>{selected.gradeReported||'Non censito'}</span>
          {selected.gradeSystemReported?' · '+selected.gradeSystemReported:''}</p>
        <div className="cb-curated-route-icons">{selectedDetails.map(item=>
          <span key={item.title} title={item.title}><ClimbingTechnicalIcon name={item.icon} size={16}/>{item.label}</span>)}</div>
        {selectedDetails.length===0&&<p>Non sono ancora disponibili dati individuali su lunghezza, spit o tiri.</p>}
      </section>}
      <section className="cb-curated-block">
        <DetailSectionHeading kicker="DIFFICOLTÀ" title="Distribuzione dei gradi"
          description="Distribuzione delle vie censite per fasce della scala francese; nessuna conversione arbitraria da altre scale."/>
        <div className="cb-curated-histogram" role="img" aria-label={GRADE_BANDS.map(b=>b.label+': '+counts[b.key]).join(', ')}>
          {GRADE_BANDS.map(b=><div key={b.key} className="cb-curated-bar">
            <strong>{fmt(counts[b.key])}</strong><div className="cb-curated-bar-track">
              <span style={{background:b.color,height:(graded?Math.max(2,counts[b.key]/Math.max(...Object.values(counts),1)*100):0)+'%'}}/>
            </div><small>{b.label}</small>
          </div>)}
        </div>
        {countsMessage&&<p className="cb-curated-note">{countsMessage}</p>}
        <p className="cb-curated-audience">{gradeAudience(scope)}</p>
      </section>
      <section className="cb-curated-block">
        <DetailSectionHeading kicker="CATALOGO" title="Settori e vie"
          description="Seleziona una fascia: i settori senza vie corrispondenti scompaiono dall'elenco."/>
        <div className="cb-curated-filters" role="group" aria-label="Filtra le vie per grado">
          {([{key:'all',label:'Tutte'},{key:'unknown',label:'Altro / n.d.'},...GRADE_BANDS] as const).map(item=>
            <button key={item.key} type="button" aria-pressed={filter===item.key}
              className={filter===item.key?'is-active':''}
              onClick={()=>{setFilter(item.key);setExpanded([]);}}>
              {'color'in item&&<i style={{background:item.color}}/>}{item.label}</button>)}
        </div>
        <label className="cb-curated-route-search">Cerca una via
          <input type="search" value={query} placeholder="Nome della via…" onChange={e=>setQuery(e.target.value)}/>
        </label>
        <p className="cb-curated-note">{shown.length} vie corrispondenti</p>
        <div className="cb-curated-sectors-list">
          {displayedSectors.map((sector)=>{
            const routes=shown.filter(r=>isClimbingDescendant(r,sector.id,byId)&&
              (r.parentId===sector.id||!allSectors.some(inner=>inner.id!==sector.id&&
                isClimbingDescendant(inner,sector.id,byId)&&isClimbingDescendant(r,inner.id,byId))));
            const open=expanded.includes(sector.id)||filter!=='all'||query.length>0;
            return <article className="cb-curated-sector-card" key={sector.id}>
              <div className="cb-curated-sector-header">
                <i style={{background:sectorColors.get(sector.id)}}/>
                <a href={href(sector)}>{sector.name}</a><small>{shown.filter(r=>isClimbingDescendant(r,sector.id,byId)).length} vie</small>
                <button type="button" aria-expanded={open} aria-label={'Apri/chiudi '+sector.name}
                  onClick={()=>setExpanded(current=>open?current.filter(x=>x!==sector.id):[...current,sector.id])}>{open?'−':'+'}</button>
              </div>
              {open&&<ul>{routes.map((r,index)=><li key={r.id} onMouseEnter={()=>setHovered(r.id)}
                onMouseLeave={()=>setHovered(null)} className={hovered===r.id?'is-hovered':''}>
                <small className="cb-curated-route-number">{index+1}</small>
                <a href={href(r)}>{r.name}</a>
                <span className="cb-curated-route-icons">{routeDetail(r).map(item=>
                  <small key={item.title} title={item.title}><ClimbingTechnicalIcon name={item.icon} size={12}/>{item.label}</small>)}</span>
                <span className="cb-curated-grade" style={{background:gradeColor(r)}}>{r.gradeReported||'—'}</span>
              </li>)}</ul>}
            </article>;
          })}
          {direct.length>0&&<article className="cb-curated-sector-card">
            <div className="cb-curated-sector-header"><span>Vie senza settore attribuito · {direct.length}</span></div>
            <ul>{direct.map(r=><li key={r.id} onMouseEnter={()=>setHovered(r.id)} onMouseLeave={()=>setHovered(null)}>
              <a href={href(r)}>{r.name}</a><span className="cb-curated-grade" style={{background:gradeColor(r)}}>{r.gradeReported||'—'}</span>
            </li>)}</ul>
          </article>}
          {shown.length===0&&<p>Nessuna via corrisponde ai filtri selezionati.</p>}
        </div>
      </section>
      {selected.kind==='site'&&nearby.places.length>0&&<section className="cb-curated-block">
        <DetailSectionHeading kicker="TERRITORIO" title="Nei dintorni"
          description="Distanze in linea d'aria: non dimostrano un accesso diretto."/>
        <ul className="cb-curated-nearby">{nearby.places.slice(0,6).map(({place,km})=>
          <li key={place.slug}><FaIcon name="location-dot" size={13}/>
            <a href={alpinePlaceLink(place)}>{place.name}</a><small>{place.kind} · {km.toFixed(1).replace('.',',')} km</small></li>)}</ul>
      </section>}
      <p className="cb-curated-legal-note">Fonte e qualificazione: archivio G1, non indicizzato. Le informazioni sono documentali e non attestano lo stato attuale delle protezioni. Crediti nella pagina <a href={import.meta.env.BASE_URL+'fonti-e-crediti/'}>Fonti e crediti</a>.</p>
    </DetailLayout>
    <SiteFooter/>
  </div>;
}
