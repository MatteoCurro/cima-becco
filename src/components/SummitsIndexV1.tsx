import { useMemo, useState, type ReactNode } from 'react';
import type { Venue } from '../types';
import type { PublishedSummit } from '../lib/summitRelease';
import { isWorldPeakSlug } from '../lib/worldPeaks';
import { venueHeight, type VenueFilters } from '../lib/venues';
import { AtlasShell, IndexResultRow, IndexTemplate, V1Brand, V1Categories, V1FloatingNavigation } from '../cimabecco-v1';

/**
 * A bbox is a *display guard*, never a claim of national identity. It covers
 * mainland/island Italy and the neighbouring alpine arc while leaving the
 * GeoNames dataset global for the EXISTING search engine.
 */
export function inCimaBeccoSummitScope(lat:number,lng:number):boolean {
  return Number.isFinite(lat)&&Number.isFinite(lng)&&
    ((lat>=35&&lat<=48.5&&lng>=6&&lng<=19.5)||
     (lat>=44&&lat<=48.5&&lng>=4.5&&lng<=18.5));
}

type SummitRow={
  key:string;name:string;gate:'G2'|'G1'|'G0';
  href?:string;summary:string;facts:string;
  altitudeM:number|null;
  originalSlug?:string;
  lat:number;lng:number;
  photo?:{url:string;caption:string};
};

export type SummitsIndexV1Props={
  verified:readonly PublishedSummit[];
  raw:readonly Venue[];
  filtersState:VenueFilters;
  favorites:ReadonlySet<string>;
  filters:ReactNode;
  map:ReactNode;
  selectedSlug:string|null;
  onFocus:(location:{lat:number;lng:number;slug?:string})=>void;
  onHover:(slug:string|null)=>void;
  expanded:boolean;
  loaded:boolean;
  sourceReady:boolean;
  error?:string|null;
};

/** Same AtlasShell/IndexTemplate as lakes, ferratas, trails and shelters.
 * Raw GeoNames is never allowed to mint /cime/<slug>/ canonical routes. */
export function SummitsIndexV1({
  verified,raw,filtersState,favorites,filters,map,selectedSlug,onFocus,onHover,expanded,
  loaded,sourceReady,error,
}:SummitsIndexV1Props){
  const [query,setQuery]=useState('');
  const [quality,setQuality]=useState<'all'|'G2'|'G1'|'G0'>('all');
  const [sort,setSort]=useState<'name'|'height'>('name');
  const [limit,setLimit]=useState(36);
  const knownIds=useMemo(()=>new Set(verified.map(v=>v.sourceIds.geonames)),[verified]);
  const rows=useMemo<SummitRow[]>(()=>{
    const result:SummitRow[]=[];
    if(quality!=='G0')for(const peak of verified){
      const gate=peak.quality.gate==='G1'?'G1':'G2';
      if(quality!=='all'&&quality!==gate)continue;
      const lat=peak.geo.point.lat,lng=peak.geo.point.lng;
      if(!inCimaBeccoSummitScope(lat,lng))continue;
      const photo=peak.media?.find(m=>m.kind==='photo'&&m.subjectVerified&&
        m.reuseAllowed&&Boolean(m.url)&&Boolean(m.author)&&Boolean(m.licence));
      const elevation=peak.facts?.elevationM;
      const altitudeM=typeof elevation?.value==='number'&&Number.isFinite(elevation.value)?
        elevation.value:null;
      const altitude=altitudeM!==null?
        altitudeM.toLocaleString('it-IT')+' m · quota documentata':'Quota non documentata';
      const originalSlug=peak.slugAliases.find(isWorldPeakSlug);
      // Reuse classic favorites/height/notable filters without making up a
      // site-derived popularity flag for published G2 records.
      if(filtersState.savedOnly&&!(favorites.has(peak.slug)||
        (originalSlug?favorites.has(originalSlug):false)))continue;
      if(filtersState.minHeightM!==null&&
        (altitudeM===null||altitudeM<filtersState.minHeightM))continue;
      if(filtersState.maxHeightM!==null&&
        (altitudeM===null||altitudeM>filtersState.maxHeightM))continue;
      if(filtersState.notableOnly&&
        !raw.some(v=>v.slug===originalSlug&&v.notable))continue;
      if(filtersState.withPhoto&&!photo)continue;
      result.push({
        key:gate+':'+peak.id,name:peak.name,gate,
        href:import.meta.env.BASE_URL+'cime/'+encodeURIComponent(peak.slug)+'/',
        summary:peak.shortSummary||[peak.administrativeHierarchy?.region,
          peak.administrativeHierarchy?.province].filter(Boolean).join(' · ')||
          'Identità geografica riconciliata con GeoNames e Wikidata',
        facts:altitude,
        altitudeM,lat,lng,originalSlug,
        photo:photo?.url?{url:photo.url,caption:[photo.author,photo.licence].filter(Boolean).join(' · ')}:undefined,
      });
    }
    if(quality==='all'||quality==='G0')for(const peak of raw){
      if(peak.type!=='hill'||!/^gn\d+-/.test(peak.slug)||
        !inCimaBeccoSummitScope(peak.lat,peak.lng))continue;
      const id=/^gn(\d+)-/.exec(peak.slug)?.[1];
      if(id&&knownIds.has(id))continue;
      const height=venueHeight(peak);
      const measured=height&&Number.isFinite(height.value)?
        height.value.toLocaleString('it-IT')+' m': 'Quota non presente';
      result.push({
        key:'g0:'+peak.slug,name:peak.name,gate:'G0',
        summary:'Punto GeoNames da riconciliare · non è un dossier pubblicato',
        facts:measured+' · '+(peak.elevationSource==='dem'?'quota da modello DEM':'quota riportata dal dataset')+' · G0',
        altitudeM:height?.value??null,lat:peak.lat,lng:peak.lng,originalSlug:peak.slug,
      });
    }
    const normalized=query.trim().toLocaleLowerCase('it-IT');
    const matching=normalized?result.filter(v=>
      (v.name+' '+v.summary+' '+v.facts).toLocaleLowerCase('it-IT').includes(normalized)):result;
    return matching.sort((a,b)=>{
      if(sort==='height'){
        return (b.altitudeM??-Infinity)-(a.altitudeM??-Infinity)||
          a.name.localeCompare(b.name,'it');
      }
      return a.name.localeCompare(b.name,'it');
    });
  },[verified,raw,quality,query,sort,knownIds,filtersState,favorites]);
  const counts=useMemo(()=>({
    g2:verified.filter(v=>v.quality.gate==='G2'&&inCimaBeccoSummitScope(v.geo.point.lat,v.geo.point.lng)).length,
    g1:verified.filter(v=>v.quality.gate==='G1'&&inCimaBeccoSummitScope(v.geo.point.lat,v.geo.point.lng)).length,
    g0:raw.filter(v=>v.type==='hill'&&/^gn\d+-/.test(v.slug)&&
      inCimaBeccoSummitScope(v.lat,v.lng)&&
      !knownIds.has(/^gn(\d+)-/.exec(v.slug)?.[1]||'')).length,
  }),[verified,raw,knownIds]);
  const qualityFilters=<div className="cbv1-summits__filters">
    <label htmlFor="cbv1-summit-query">CERCA NELL'INDICE VISIBILE
      <input id="cbv1-summit-query" type="search" value={query} onChange={event=>{
        setQuery(event.target.value);setLimit(36);
      }} placeholder="Nome della cima…" />
    </label>
    <label htmlFor="cbv1-summit-quality">LIVELLO DI VERIFICA
      <select id="cbv1-summit-quality" value={quality} onChange={event=>{
        setQuality(event.target.value as typeof quality);setLimit(36);
      }}>
        <option value="all">Tutti · livelli distinti</option>
        <option value="G2">Solo dossier verificati G2</option>
        <option value="G1">Schede geografiche G1</option>
        <option value="G0">Solo punti GeoNames G0</option>
      </select>
    </label>
    <label htmlFor="cbv1-summit-sort">ORDINA
      <select id="cbv1-summit-sort" value={sort} onChange={event=>{
        setSort(event.target.value as typeof sort);setLimit(36);
      }}>
        <option value="name">Nome A–Z</option>
        <option value="height">Quota decrescente</option>
      </select>
    </label>
  </div>;
  return <AtlasShell
    layout="index"
    expandStage={false}
    className={expanded?'cbv1-summit-shell is-expanded':'cbv1-summit-shell'}
    brand={<V1Brand/>}
    categories={<V1Categories active="peaks"/>}
    floatingNavigation={<V1FloatingNavigation/>}
    railLabel="Indice delle cime: dossier pubblicati G2 e sorgente GeoNames G0"
    stageLabel="Mappa MapLibre con i punti GeoNames già caricati a vista"
    railFooter={<p className="cbv1-rail__source">Punto georeferenziato ≠ accesso alla vetta. Dati e licenze in <a href="/fonti-e-crediti/">Fonti e crediti</a>.</p>}
    stage={<div className="cbv1-route__map">
      <div className="map-wrap cbv1-route__map-wrap">{map}</div>
    </div>}
  >
    <IndexTemplate
      filters={<div className="cbv1-summits__filter-stack">{filters}{qualityFilters}</div>}
      title="CIME."
      description="Le cime documentate hanno una propria scheda. I punti geografici ancora da riconciliare restano consultabili sulla carta, senza attestazioni sulla percorribilità."
      headingSlot={<div className="cbv1-summits__counts">
        <span>ATLANTE / GEOGRAFIA / VETTE</span>
        <p>{counts.g2.toLocaleString('it-IT')} dossier G2 · {counts.g1.toLocaleString('it-IT')} schede G1 · {counts.g0.toLocaleString('it-IT')} punti G0 caricati nella zona</p>
        <p>Il filtro G0/G2 agisce sull'elenco; la mappa conserva tutte le geometrie della zona. Per cercare fuori carta usa la ricerca geografica.</p>
        {error&&<p role="alert">{error}</p>}
      </div>}
      items={rows.slice(0,limit)}
      getKey={row=>row.key}
      emptyMessage={!loaded||!sourceReady?'Caricamento delle sorgenti delle cime…':
        'Nessuna cima corrisponde ai filtri. Cambia livello o inquadratura.'}
      resultLabel={()=>`${Math.min(limit,rows.length).toLocaleString('it-IT')} di ${rows.length.toLocaleString('it-IT')} risultati · senza equivalenze presunte`}
      renderRow={row=><div className="cbv1-summits__row">
        <IndexResultRow
          href={row.href}
          onActivate={!row.href?()=>onFocus({lat:row.lat,lng:row.lng,slug:row.originalSlug}):undefined}
          actionLabel={'Inquadra la cima di fonte sulla mappa: '+row.name}
          title={row.name}
          eyebrow={row.gate==='G2'?'CIMA VERIFICATA · DOSSIER':row.gate==='G1'?'CIMA · SCHEDA GEOGRAFICA':'PUNTO GEOGRAFICO'}
          summary={row.summary}
          facts={row.facts}
          media={row.photo?<img src={row.photo.url} alt={'Fotografia verificata: '+row.name}
            loading="lazy" decoding="async"/>:undefined}
          highlighted={Boolean(row.originalSlug&&row.originalSlug===selectedSlug)}
          onHighlight={active=>onHover(active?row.originalSlug||null:null)}
        />
        {row.gate!=='G0'&&<button type="button" className="cbv1-summits__focus"
          onClick={()=>onFocus({lat:row.lat,lng:row.lng,slug:row.originalSlug})}>
          Inquadra sulla mappa
        </button>}
      </div>}
    />
    {rows.length>limit&&<button type="button" className="cbv1-index__more"
      onClick={()=>setLimit(n=>n+36)}>Mostra altre cime ({rows.length-limit} rimanenti)</button>}
    <p className="cbv1-explore__source">Il perimetro di visualizzazione è un filtro geografico approssimativo per l'Italia e l'arco alpino confinante, non una certificazione del confine amministrativo. La carta non attesta itinerari, attacchi, accessibilità o condizioni attuali.</p>
  </AtlasShell>;
}
