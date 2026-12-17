import { AtlasIcon } from './AtlasIcon';
import { DossierHero } from '../cimabecco-v1/DossierTemplate';
import { useEffect, useMemo, useState } from 'react';
import type { AlpinePlace } from '../lib/alpinePlaces';
import type { FerrataDossier, FerrataTourMetric } from '../lib/ferrataRelease';
import { ferrataHref, loadFerrataDossiers } from '../lib/ferrataRelease';
import { loadReviewedVieferrate, type ReviewedVieferrate } from '../lib/ferrataVieferrateReviewed';
import { loadFerrataOsmSourceLines, type FerrataOsmSourceLine } from '../lib/ferrataOsmSource';
import { cortinaSourceDocuments, cortinaSourceHref } from '../lib/ferrataCortinaSources';
import type { CortinaSourceDocument } from '../lib/ferrataCortinaSources';
import { SiteHeader, SiteFooter } from './SiteChrome';
import { DetailFacts, DetailMetrics, DetailSectionHeading } from './DetailPrimitives';
import { ThemedDetailLayout } from '../cimabecco-v1/ThemedDetailLayout';
import { AlpineAtlasMap } from './AlpineAtlasMap';
import { FerrataIndexV1, type FerrataIndexV1Item } from './FerrataIndexV1';
import { MapContextLabel } from './MapContextLabel';
import { FerrataGpxAction, FerrataTrackCredit, useFerrataMappedGpx, type MappedFerrata } from './FerrataMappedGpx';
import { AtlasCompletionButton,usePublicCompletionCounts,CompletionPeople } from './AtlasCompletion';
import { usePageTitle } from '../lib/pageTitle';
import '../alpineAtlas.css';
import '../alpineExplore.css';
import '../locationProfile.css';
import './ferrataPage.css';

const EMPTY_PLACES: AlpinePlace[]=[];
const EMPTY_SOURCE_LINES:FerrataOsmSourceLine[]=[];
const viewSlug=()=>{
  const base=import.meta.env.BASE_URL;
  const path=window.location.pathname.startsWith(base)
    ?window.location.pathname.slice(base.length).split('/').filter(Boolean):[];
  return path.length===2&&path[0]==='ferrate'&&/^[a-z0-9-]+$/.test(path[1])?path[1]:null;
};
const viewCortinaSourceSlug=()=>{
  const base=import.meta.env.BASE_URL;
  const path=window.location.pathname.startsWith(base)
    ?window.location.pathname.slice(base.length).split('/').filter(Boolean):[];
  return path.length===4&&path[0]==='ferrate'&&path[1]==='fonti'&&
    path[2]==='cortina'&&/^[a-z0-9-]+$/.test(path[3])?path[3]:null;
};
const formatted=(value:number,maximumFractionDigits=0)=>
  value.toLocaleString('it-IT',{maximumFractionDigits});
const tourValue=(f:FerrataDossier,key:FerrataTourMetric)=>Number(f.reportedWholeTour[key].value);
const tours=(f:FerrataDossier)=>[
  {label:'Giro completo · km',value:formatted(tourValue(f,'distanceKm'),1)},
  {label:'Giro completo · durata',value:Math.floor(tourValue(f,'durationMin')/60)+' h '+String(tourValue(f,'durationMin')%60).padStart(2,'0')+' min'},
  {label:'Giro completo · salita',value:formatted(tourValue(f,'gainM'))+' m'},
  {label:'Difficoltà tecnica · fonte',value:f.technicalDifficulty.originalValue},
];
function ironico(f:FerrataDossier){
  const gain=tourValue(f,'gainM');
  const distance=tourValue(f,'distanceKm');
  const original=f.technicalDifficulty.originalValue;
  const maxGrade=original.split('/').at(-1)||original;
  const highEffort=gain>=1000||distance>=14;
  if(highEffort)return {
    label:maxGrade>='C'?'IL VUOTO TI FA CIAO':'GAMBE IN SCIOPERO',
    reason:'Impegno fisico elevato del giro completo: grado originale '+original+' e lunghezza restano dimensioni distinte.',
  };
  if(maxGrade>='C')return {
    label:maxGrade>='D'?'IL VUOTO TI FA CIAO':'AVAMBRACCI IN LEASING',
    reason:'Grado tecnico originale '+original+' nella scala di fonte, senza conversione né stima da GPS.',
  };
  if(maxGrade==='B')return {
    label:'NON FARE IL FENOMENO',
    reason:'Grado tecnico originale: '+original+'.',
  };
  return {
    label:'MUOVI QUELLE GAMBE',
    reason:'Grado tecnico originale '+original+': valutare anche cammino, dislivello e rientro.',
  };
}
function ferrataSource(f:FerrataDossier){return f.sources[0];}
function nameOfRole(role:string){
  return ({
    approach_area:'Area di avvicinamento',
    source_named_support_place:'Rifugio / punto citato dalla fonte',
    source_named_waypoint:'Riferimento nel percorso',
    route_area:'Area della ferrata',
    summit_area:'Area sommitale',
    return_area:'Area di rientro',
  } as Record<string,string>)[role]||'Luogo citato dalla fonte';
}
function FerrataDossierMap({point,name,caption,track}: {
  point:{lat:number;lng:number}; name:string; caption:string; track:MappedFerrata|null;
}){
  const label=track?'Traccia cartografica · '+name:caption;
  return <section className="cb-location-side-map" aria-label={label}>
    <MapContextLabel kicker={track?'TRACCIA CARTOGRAFICA':'RIFERIMENTO GEOGRAFICO'} title={name}/>
    <AlpineAtlasMap places={EMPTY_PLACES} kind="borgo"
      presentation={document.documentElement.classList.contains('cb-cimabecco-v1')?'detail':'index'}
      selectedPoint={track?null:{lat:point.lat,lng:point.lng,name,icon:'map-pin'}}
      routes={track?.routes} ferrataTrack={Boolean(track)} height="100%" caption={label}/>
  </section>;
}
function FerrataDetail({entry}:{entry:FerrataDossier}){
  const point=entry.geo.point;
  const track=useFerrataMappedGpx(entry);
  const mood=ironico(entry);
  const source=ferrataSource(entry);
  const v1Design=typeof document!=='undefined'&&
    document.documentElement.classList.contains('cb-cimabecco-v1');
  return <div className="cb-explore-page">
    {!v1Design&&<SiteHeader sticky/>}
    <main className="cb-explore-detail-shell">
      <ThemedDetailLayout category="ferrate" backHref={import.meta.env.BASE_URL+'ferrate/'}
        backLabel="Tutte le ferrate"
        sidebarLabel={(track?'Traccia cartografica · ':'Riferimento geografico · ')+entry.name}
        className="cb-ferrata-profile"
        sidebar={<FerrataDossierMap point={point} name={entry.name}
          caption="Punto di riferimento della guida, non attacco" track={track}/>}>
        <DossierHero eyebrow={<><span className="cb-atlas-kind">VIA FERRATA</span></>} title={entry.name}>
        <p className="cbv1-dossier__lead">{entry.shortSummary}</p>
            <p className="cb-location-muted-note">{entry.locationLabel}</p>
            <DetailMetrics items={tours(entry)} label="Metriche e grado riportati dall'ente"/>
            <div className="cb-ferrata-ironic" aria-label="Soprannome ironico, non difficoltà ufficiale">
              <strong>{mood.label}</strong><p>{mood.reason}</p>
            </div>
            <AtlasCompletionButton kind="ferrata" entityId={entry.slug} name={entry.name}/>
            <div className="cb-location-actions">
              <FerrataGpxAction track={track}/>
              <a className="cb-location-action-primary" href={source.url} target="_blank"
                rel="noopener noreferrer">CONSULTA LA SCHEDA UFFICIALE <AtlasIcon name="arrow-up-right" size={14}/></a>
            </div>
      </DossierHero>
        <section className="cb-location-section">
          <DetailSectionHeading kicker="01 / LA FERRATA" title="Caratteristiche e contesto"/>
          <p>{entry.description}</p>
          <DetailFacts rows={[
            {label:'Grado tecnico ferrata · originale',value:entry.technicalDifficulty.originalValue+' · '+entry.technicalDifficulty.sourceLabel},
            ...(entry.technicalDifficulty.sourceGradeVerbatim!==entry.technicalDifficulty.originalValue
              ?[{label:'Altra classificazione della fonte',value:entry.technicalDifficulty.sourceGradeVerbatim.split(' ').at(-1)+' · scala distinta'}]:[]),
            {label:'Scala dichiarata',value:entry.technicalDifficulty.originalScale},
            {label:'Distanza dell’intero giro',value:formatted(tourValue(entry,'distanceKm'),1)+' km (non sviluppo tecnico)'},
            {label:'Salita e discesa dell’intero giro',value:formatted(tourValue(entry,'gainM'))+' m / '+formatted(tourValue(entry,'lossM'))+' m'},
            {label:'Quote del giro · fonte',value:formatted(tourValue(entry,'lowestM'))+'–'+formatted(tourValue(entry,'highestM'))+' m'},
            {label:'Sviluppo del cavo / tratto tecnico',value:'Non rilevato separatamente'},
            {label:'Attacco e uscita esatti',value:'Non georeferenziati in modo autonomo'},
            {label:'Controllo dei dati descrittivi',value:entry.checkedAt},
          ]}/>
        </section>
        <FerrataTrackCredit track={track}/>
        <section className="cb-location-section">
          <DetailSectionHeading kicker="02 / AVVICINAMENTO" title="Come si raggiunge la zona della ferrata"/>
          <p>{entry.approachDescription}</p>
        </section>
        <section className="cb-location-section">
          <DetailSectionHeading kicker="03 / RIENTRO" title="Discesa e alternative documentate"/>
          <p>{entry.returnDescription}</p>
        </section>
        <section className="cb-location-section">
          <DetailSectionHeading kicker="04 / TERRITORIO" title="Rifugi e luoghi citati nella guida"/>
          <ul className="cb-ferrata-places">{entry.sourceNamedPlaces.map(place=>
            <li key={place.name}><strong>{place.name}</strong><span>{nameOfRole(place.role)}</span></li>)}</ul>
          {entry.documentedAlternativeTours.length>0&&
            <div className="cb-ferrata-alternative-tours">
              <h3>Altri giri documentati della stessa ferrata</h3>
              <p>Le schede qui riportate descrivono <strong>percorsi di accesso differenti alla stessa via</strong>, non altre ferrate o tracce automaticamente equivalenti.</p>
              {entry.documentedAlternativeTours.map(t=>
                <p key={t.sourceTourId}><a href={t.sourceUrl} target="_blank" rel="noopener noreferrer">
                  Consulta il giro alternativo ufficiale {t.sourceTourId} <AtlasIcon name="arrow-up-right" size={14}/></a></p>)}
            </div>}
        </section>
        <section className="cb-location-section">
          <DetailSectionHeading kicker="05 / SICUREZZA" title="Prima di metterti in marcia"/>
          <p>{entry.planning}</p>
          <p>Fonte descrittiva e metrica: <a href={source.url} target="_blank" rel="noopener noreferrer">{source.provider}</a>. Per attribuzioni e provenienza consulta <a href={import.meta.env.BASE_URL+'fonti-e-crediti/'}>Fonti e crediti</a>.</p>
        </section>
      </ThemedDetailLayout>
    </main>
    {!v1Design&&<SiteFooter/>}
  </div>;
}

/** Reviewed VieFerrate dossier: original editorial narrative, exact geographic role. */
function ReviewedFerrataDetail({entry}:{entry:ReviewedVieferrate}){
  const geo=entry.geo;
  const track=useFerrataMappedGpx({id:entry.canonicalId,slug:entry.slug,name:entry.name});
  const planning=entry.editorial.planning?.replace('Il punto cartografico è un riferimento della via, non una traccia GPS continua.','').trim();
  const positionDescription=geo.role==='ferrata_entry'?'Attacco della ferrata documentato dalla fonte':
    geo.role==='ferrata_exit'?'Uscita documentata dalla fonte':
    geo.role==='technical_waypoint'?'Punto tecnico documentato dalla fonte':
    'Riferimento geografico, non necessariamente attacco o parcheggio';
  const facts=[
    {label:'Difficoltà · valore originale',value:entry.facts.originalGrade||'Non documentata'},
    {label:'Scala dichiarata',value:entry.facts.gradeScale||'Non documentata'},
    {label:'Ruolo delle coordinate',value:positionDescription},
    {label:'Attrezzature storicamente documentate',
      value:entry.facts.equipment?.length?entry.facts.equipment.join(', '):'Non documentate'},
    ...Object.entries(entry.facts.sourceDurationsMinutesByRole||{})
      .filter(([,v])=>typeof v==='number'&&Number.isFinite(v))
      .map(([k,v])=>({label:'Tempo dichiarato · '+k,value:String(v)+' min'})),
    ...Object.entries(entry.facts.sourceGainMetresByRole||{})
      .filter(([,v])=>typeof v==='number'&&Number.isFinite(v))
      .map(([k,v])=>({label:'Dislivello dichiarato · '+k,value:String(v)+' m'})),
    {label:'Fatti controllati',value:entry.checkedAt},
  ];
  const v1Design=typeof document!=='undefined'&&
    document.documentElement.classList.contains('cb-cimabecco-v1');
  return <div className="cb-explore-page">
    {!v1Design&&<SiteHeader sticky/>}
    <main className="cb-explore-detail-shell">
      <ThemedDetailLayout category="ferrate" backHref={import.meta.env.BASE_URL+'ferrate/'}
        backLabel="Tutte le ferrate" className="cb-ferrata-profile"
        sidebarLabel={(track?'Traccia cartografica · ':'Riferimento geografico · ')+entry.name}
        sidebar={<FerrataDossierMap point={geo} name={entry.name}
          caption={positionDescription} track={track}/>}>
        <DossierHero eyebrow={<><span className="cb-atlas-kind">{entry.kind==='equipped_trail'?'SENTIERO ATTREZZATO':'VIA FERRATA'}</span></>} title={entry.name}>
        <p className="cbv1-dossier__lead">{entry.editorial.summary}</p>
          <AtlasCompletionButton kind="ferrata" entityId={entry.slug} name={entry.name}/>
          <div className="cb-location-actions">
            <FerrataGpxAction track={track}/>
            <a className="cb-location-action-primary" href={entry.sourceUrl}
              target="_blank" rel="noopener noreferrer">CONSULTA LA RELAZIONE ORIGINALE <AtlasIcon name="arrow-up-right" size={14}/></a>
          </div>
      </DossierHero>
        <section className="cb-location-section">
          <DetailSectionHeading kicker="01 / PERCORSO" title="Caratteristiche della ferrata"/>
          <p>{entry.editorial.ferrata}</p><DetailFacts rows={facts}/>
        </section>
        <FerrataTrackCredit track={track}/>
        <section className="cb-location-section">
          <DetailSectionHeading kicker="02 / AVVICINAMENTO" title="Accesso e avvicinamento"/>
          <p>{entry.editorial.approach}</p>
        </section>
        <section className="cb-location-section">
          <DetailSectionHeading kicker="03 / RIENTRO" title="Discesa e rientro"/>
          <p>{entry.editorial.return}</p>
        </section>
        <section className="cb-location-section">
          <DetailSectionHeading kicker="04 / PREPARAZIONE" title="Informazioni per pianificare"/>
          {planning&&<p>{planning}</p>}
          <p>Fonte storica: <a href={entry.sourceUrl} target="_blank" rel="noopener noreferrer">VieFerrate.it</a>.
            Per attribuzioni e licenze consulta <a href={import.meta.env.BASE_URL+'fonti-e-crediti/'}>Fonti e crediti</a>.</p>
        </section>
      </ThemedDetailLayout>
    </main>
    {!v1Design&&<SiteFooter/>}
  </div>;
}

/** Source-document preview, deliberately NOT a geographically identified G1 ferrata. */
function CortinaSourceDetail({entry}:{entry:CortinaSourceDocument}){
  const hours=(v:number)=>Math.floor(v/60)+' h '+String(v%60).padStart(2,'0')+' min';
  const v1Design=typeof document!=='undefined'&&
    document.documentElement.classList.contains('cb-cimabecco-v1');
  return <div className="cb-explore-page">
    {!v1Design&&<SiteHeader sticky/>}
    <main className="cb-explore-detail-shell">
      <ThemedDetailLayout category="ferrate" backHref={import.meta.env.BASE_URL+'ferrate/'}
        backLabel="Tutte le ferrate e le fonti"
        sidebarLabel={'Fonte documentale Cortina · '+entry.name}
        className="cb-ferrata-profile"
        sidebar={<section className="cb-location-side-map" aria-label="Localizzazione non ancora verificata">
          <MapContextLabel kicker="CENSIMENTO DELLA FONTE · NON TRACCIA" title="Geografia in verifica"/>
          <div className="cb-location-muted-note cb-ferrata-map-warning">
            La fonte indica la partenza del giro, ma non localizza l’attacco della ferrata.
          </div>
          <p><a href={entry.sourceUrl} target="_blank" rel="noopener noreferrer">Consulta l'articolo ufficiale Cortina <AtlasIcon name="arrow-up-right" size={14}/></a></p>
        </section>}>
        <DossierHero eyebrow={<><span className="cb-atlas-kind">ARCHIVIO FONTI</span></>} title={entry.name}>
        <p className="cbv1-dossier__lead">Documento del catalogo Cortina Dolomiti, con i dati del giro completo.</p>
          <p className="cb-location-muted-note">{entry.sourceRegionalContext}</p>
          <DetailMetrics label="Metriche dichiarate dalla fonte" items={[
            {label:'Difficoltà · categoria Cortina',value:entry.sourceDifficulty},
            {label:'Durata giro completo',value:hours(entry.durationMin!)},
            {label:'Dislivello positivo · giro',value:entry.gainM!==null?formatted(entry.gainM)+' m':'Non disponibile'},
            {label:'Quota riportata',value:entry.altitudeM!==null?formatted(entry.altitudeM)+' m':'Non disponibile'},
          ]}/>
          <div className="cb-location-actions"><a className="cb-location-action-primary"
            href={entry.sourceUrl} target="_blank" rel="noopener noreferrer">
            LEGGI LA FONTE UFFICIALE <AtlasIcon name="arrow-up-right" size={14}/></a></div>
      </DossierHero>
        <section className="cb-location-section">
          <DetailSectionHeading kicker="01 / FONTE" title="Dati dichiarati per il tour"/>
          <DetailFacts rows={[
            {label:'Categoria originale',value:entry.sourceDifficulty+' · scala qualitativa di Cortina Marketing'},
            {label:'Tempo del tour',value:hours(entry.durationMin!)},
            {label:'Salita complessiva',value:entry.gainM!==null?formatted(entry.gainM)+' m':'Non disponibile'},
            {label:'Discesa complessiva',value:entry.lossM!==null?formatted(entry.lossM)+' m':'Non disponibile'},
            {label:'Quota riportata',value:entry.altitudeM!==null?formatted(entry.altitudeM)+' m':'Non disponibile'},
            {label:'Grado tecnico A–F',value:'Non riportato dalla fonte in questa scala'},
            {label:'Lunghezza del tratto attrezzato',value:'Non disponibile'},
            {label:'Attacco/uscita tecnici',value:'Identità geografica non verificata'},
          ]}/>
        </section>
        <section className="cb-location-section">
          <DetailSectionHeading kicker="02 / RIFERIMENTI" title="Luoghi citati dalla fonte"/>
          <DetailFacts rows={[
            {label:'Partenza del tour (testo)',value:entry.startAsText||'Non disponibile'},
            {label:'Arrivo del tour (testo)',value:entry.endAsText||'Non disponibile'},
          ]}/>
          {entry.namedPlaceMentions.some(p=>p.role==='source_named_support_place')&&
            <ul className="cb-ferrata-places">{entry.namedPlaceMentions
              .filter(p=>p.role==='source_named_support_place').map((p,i)=>
                <li key={p.name+i}><strong>{p.name}</strong><span>Luogo d'appoggio citato</span></li>)}</ul>}
        </section>
        <section className="cb-location-section">
          <DetailSectionHeading kicker="03 / QUALITÀ" title="Verifiche ancora necessarie"/>
          <p>Documento originale riconciliato con l'indice della fonte. Non è ancora un dossier
            geografico verificato né una scheda tecnica completa: mancano posizione fisica del tracciato,
            verifica delle relazioni e, quando non presente, grado tecnico nella relativa scala.</p>
          <p>Fonte: <a href={entry.sourceUrl} target="_blank" rel="noopener noreferrer">
            Cortina Marketing · articolo originale</a>. <a href={import.meta.env.BASE_URL+'fonti-e-crediti/'}>
            Fonti e crediti</a>.</p>
        </section>
      </ThemedDetailLayout>
    </main>
    {!v1Design&&<SiteFooter/>}
  </div>;
}

export function FerrataPage(){
  const [entries,setEntries]=useState<FerrataDossier[]>([]);
  const [osmFerrate,setOsmFerrate]=useState<{slug:string;name:string;coordinate:[number,number]}[]>([]);
  const [reviewed,setReviewed]=useState<ReviewedVieferrate[]>([]);
  const [reviewedPending,setReviewedPending]=useState(true);
  const [reviewedError,setReviewedError]=useState(false);
  const [pending,setPending]=useState(true);
  const [error,setError]=useState(false);
  const [query,setQuery]=useState('');
  const [v1VisibleCount,setV1VisibleCount]=useState(40);
  const [grade,setGrade]=useState('');
  const [showOsmSource,setShowOsmSource]=useState(false);
  const [osmSourceLines,setOsmSourceLines]=useState<FerrataOsmSourceLine[]>([]);
  const [osmLoading,setOsmLoading]=useState(false);
  const [osmError,setOsmError]=useState(false);
  const slug=viewSlug();
  const sourceSlug=viewCortinaSourceSlug();
  const selected=entries.find(x=>x.slug===slug);
  const selectedReviewed=reviewed.find(x=>x.slug===slug);
  const selectedSource=cortinaSourceDocuments.find(x=>x.slug===sourceSlug);
  usePageTitle(selectedSource?selectedSource.name+' · Fonte Cortina | Cima Becco':
    selected?selected.name+' · Ferrate | Cima Becco':
    selectedReviewed?selectedReviewed.name+' · Ferrate | Cima Becco':'Vie ferrate documentate | Cima Becco');
  useEffect(()=>{
    const controller=new AbortController();
    void fetch(import.meta.env.BASE_URL+'data/atlas/ferrate-osm-source-v1.json',{signal:controller.signal})
      .then(r=>r.ok?r.json():null).then((value:unknown)=>{
        if(controller.signal.aborted||!value||typeof value!=='object')return;
        const projection=value as {schema?:string;rows?:unknown[]};
        if(projection.schema!=='cimabecco.ferrate-osm-source.v1'||!Array.isArray(projection.rows))return;
        const rows=projection.rows.filter((x):x is {slug:string;name:string;coordinate:[number,number]}=>{
          if(!x||typeof x!=='object')return false;
          const r=x as {slug?:unknown;name?:unknown;coordinate?:unknown};
          return typeof r.slug==='string'&&/^osm-hiking-[1-9]\d*$/.test(r.slug)&&typeof r.name==='string'&&r.name.trim().length>0&&Array.isArray(r.coordinate)&&r.coordinate.length===2&&r.coordinate.every(Number.isFinite)&&Math.abs(r.coordinate[0])<=180&&Math.abs(r.coordinate[1])<=85;
        });
        setOsmFerrate(rows);
      }).catch(()=>{});
    return ()=>controller.abort();
  },[]);
  useEffect(()=>{
    let active=true;
    void loadFerrataDossiers().then(rows=>{if(active)setEntries(rows);})
      .catch(()=>{if(active)setError(true);})
      .finally(()=>{if(active)setPending(false);});
    return ()=>{active=false;};
  },[]);
  useEffect(()=>{
    let active=true;
    void loadReviewedVieferrate().then(rows=>{if(active)setReviewed(rows);})
      .catch(()=>{if(active)setReviewedError(true);})
      .finally(()=>{if(active)setReviewedPending(false);});
    return ()=>{active=false;};
  },[]);
  useEffect(()=>{
    if(!showOsmSource||osmSourceLines.length||osmError)return;
    let active=true;
    setOsmLoading(true);
    void loadFerrataOsmSourceLines()
      .then(rows=>{if(active)setOsmSourceLines(rows);})
      .catch(()=>{if(active)setOsmError(true);})
      .finally(()=>{if(active)setOsmLoading(false);});
    return ()=>{active=false;};
  },[showOsmSource,osmSourceLines.length,osmError]);
  const availableGrades=useMemo(()=>[...new Set([...entries.map(e=>e.technicalDifficulty.originalValue),...reviewed.filter(e=>e.kind==='ferrata').map(e=>e.facts.originalGrade||'').filter(Boolean)])].sort((a,b)=>a.localeCompare(b)),[entries,reviewed]);
  const matches=useMemo(()=>entries.filter(e=>
    (!grade||e.technicalDifficulty.originalValue===grade) &&
    (!query.trim()||[e.name,e.locationLabel,e.shortSummary,...e.aliases.map(a=>a.value)]
      .some(t=>t.toLocaleLowerCase('it-IT').includes(query.trim().toLocaleLowerCase('it-IT'))))
  ),[entries,query,grade]);
  const reviewedMatches=useMemo(()=>reviewed.filter(e=>
    e.kind==='ferrata' && (!grade||e.facts.originalGrade===grade) &&
    (!query.trim()||[e.name,e.editorial.summary,e.editorial.approach]
      .some(t=>t.toLocaleLowerCase('it-IT').includes(query.trim().toLocaleLowerCase('it-IT'))))
  ),[reviewed,query,grade]);
  const sourceMatches=useMemo(()=>cortinaSourceDocuments.filter(item=>
    item.tourKind!=='equipped_trail_g0' && (!query.trim()||[item.name,item.sourceRegionalContext,item.startAsText||'',
      item.endAsText||'',item.supportPlacesAsText||''].some(t=>
        t.toLocaleLowerCase('it-IT').includes(query.trim().toLocaleLowerCase('it-IT'))))),[query]);
  const people=usePublicCompletionCounts('ferrata',[
    ...matches.map(item=>item.slug),...reviewedMatches.map(item=>item.slug),
  ]);
  const osmMatches=useMemo(()=>grade?[]:osmFerrate.filter(e=>!query.trim()||e.name.toLocaleLowerCase('it-IT').includes(query.trim().toLocaleLowerCase('it-IT'))),[osmFerrate,query,grade]);
  const points=useMemo(()=>[
    ...matches.map(e=>({slug:e.slug,name:e.name,lat:e.geo.point.lat,lng:e.geo.point.lng,
      subtype:'ferrata_tour_reference_point'})),
    ...reviewedMatches.filter(e=>!matches.some(m=>m.slug===e.slug)).map(e=>({
      slug:e.slug,name:e.name,lat:e.geo.lat,lng:e.geo.lng,subtype:'ferrata_tour_reference_point'})),
    ...osmMatches.map(e=>({slug:e.slug,name:e.name,lng:e.coordinate[0],lat:e.coordinate[1],subtype:'ferrata_tour_reference_point'})),
  ],[matches,reviewedMatches,osmMatches]);
  // Classic and V1 consume exactly the same published G2 and documentary G0.
  // Grade filtering intentionally applies only to actual ferrata dossiers.
  const v1Enabled=typeof document!=='undefined'&&document.documentElement.classList.contains('cb-cimabecco-v1');
  const ferrataFilters=<div className={v1Enabled ? "cb-ferrata-filters cb-ferrata-filters--v1" : "cb-ferrata-filters"}>
    <label>Cerca ferrata <input type="search" value={query} onChange={event=>{
      setQuery(event.target.value);setV1VisibleCount(40);
    }} placeholder="Nome, zona, rifugio…"/></label>
    <label>Grado nella scala della fonte
      <select value={grade} onChange={event=>{
        setGrade(event.target.value);setV1VisibleCount(40);
      }}>
        <option value="">Tutti i gradi</option>
        {availableGrades.map(value=><option key={value} value={value}>{value}</option>)}
      </select>
    </label>
  </div>;
  const sourceOverlayToggle=<div className="cbv1-ferrata__source-toggle">
    <button className="cb-ferrata-osm-source-toggle" type="button" aria-pressed={showOsmSource}
      onClick={()=>setShowOsmSource(value=>!value)}>
      {showOsmSource?'Nascondi':'Mostra'} tratti attrezzati OSM · fonte OSM
    </button>
    {osmLoading&&<p>Caricamento delle geometrie di fonte…</p>}
    {osmError&&<p role="alert">Il livello OSM non è disponibile. I dossier restano consultabili.</p>}
  </div>;
  const verifiedReviewMatches=reviewedMatches.filter(e=>!matches.some(m=>m.slug===e.slug));
  const indexItems:FerrataIndexV1Item[]=[
    ...matches.map(e=>({
      id:e.id,href:ferrataHref(e.slug),title:e.name,
      eyebrow:'VIA FERRATA · '+e.technicalDifficulty.originalValue,
      summary:e.locationLabel+' · '+e.shortSummary,
      facts:formatted(tourValue(e,'distanceKm'),1)+' km del giro completo · +'+
        formatted(tourValue(e,'gainM'))+' m del giro · '+Math.floor(tourValue(e,'durationMin')/60)+' h',
      gate:'G2' as const,mapSlug:e.slug,
    })),
    ...verifiedReviewMatches.map(e=>({
      id:e.canonicalId,href:ferrataHref(e.slug),title:e.name,
      eyebrow:(e.kind==='equipped_trail'?'SENTIERO ATTREZZATO':'VIA FERRATA')+
        ' · '+(e.facts.originalGrade||'grado non pubblicato'),
      summary:e.editorial.summary,
      facts:'Identità geografica verificata · VieFerrate.it',
      gate:'G2' as const,mapSlug:e.slug,
    })),
    ...osmMatches.map(e=>({
      id:e.slug,href:import.meta.env.BASE_URL+'route/'+e.slug+'/',title:e.name,
      eyebrow:'VIA FERRATA · TRACCIA OSM',summary:'Tracciato denominato ferrata nella fonte cartografica.',
      facts:'Geometria di fonte · difficoltà e condizioni non verificate',gate:'G0' as const,mapSlug:e.slug,
    })),
    ...(grade?[]:sourceMatches.map(e=>({
      id:e.id,href:cortinaSourceHref(e.slug),title:e.name,
      eyebrow:'DOCUMENTO CORTINA',
      summary:e.sourceRegionalContext+' · '+e.sourceDifficulty+' (categoria documentale non convertita)',
      facts:'Giro descritto dalla fonte · nessuna posizione, via o attacco verificati',
      gate:'G0' as const,
    }))),
  ];
  const mapLinks=new Map(indexItems.filter(item=>item.mapSlug).map(item=>[item.mapSlug!,item.href]));
  if(v1Enabled&&!slug&&!sourceSlug){
    return <FerrataIndexV1
      items={indexItems.slice(0,v1VisibleCount)}
      total={indexItems.length} remaining={Math.max(0,indexItems.length-v1VisibleCount)}
      pending={pending||reviewedPending}
      filters={<div className="cbv1-filters cb-ferrata-index-controls">{ferrataFilters}{sourceOverlayToggle}</div>}
      status={<>
        {error&&<p role="alert">Il catalogo ufficiale non è disponibile; nessun record è stato ricostruito.</p>}
        {reviewedError&&<p role="alert">Le schede VieFerrate non sono temporaneamente disponibili.</p>}
      </>}
      mapPoints={points}
      mapLinks={mapLinks}
      osmSourceLines={showOsmSource?osmSourceLines:EMPTY_SOURCE_LINES}
      onOsmSourceLineSelect={line=>{
        const match=/^osm:way:([1-9][0-9]*)$/.exec(line.slug);
        if(match)window.open('https://www.openstreetmap.org/way/'+match[1],
          '_blank','noopener,noreferrer');
      }}
      onLoadMore={v1VisibleCount<indexItems.length
        ?()=>setV1VisibleCount(n=>n+40):undefined}
    />;
  }

  if(sourceSlug&&selectedSource)return <CortinaSourceDetail entry={selectedSource}/>;
  if(sourceSlug)return <div className="cb-explore-page"><SiteHeader sticky/><main className="cb-explore-detail-shell">
    <div className="cb-explore-no-data"><h1>Documento non disponibile</h1>
      <a href={import.meta.env.BASE_URL+'ferrate/'}>Torna al catalogo ufficiale</a>
    </div></main><SiteFooter/></div>;
  if(slug&&selected)return <FerrataDetail entry={selected}/>;
  if(slug&&selectedReviewed)return <ReviewedFerrataDetail entry={selectedReviewed}/>;
  if(slug)return <div className="cb-explore-page"><SiteHeader sticky/><main className="cb-explore-detail-shell">
    <div className="cb-explore-no-data"><h1>{pending||reviewedPending?'Caricamento ferrata…':'Scheda non disponibile'}</h1>
      <a href={import.meta.env.BASE_URL+'ferrate/'}>Consulta le ferrate documentate</a>
    </div></main><SiteFooter/></div>;
  return <div className="cb-explore-page cb-ferrata-list">
    <SiteHeader sticky/>
    <main className="cb-ferrata-catalogue">
      <div className="cb-ferrata-catalogue-head">
        <span className="cb-atlas-kind">ATLANTE · VIE FERRATE</span>
        <h1>FERRATE.</h1>
        <p>Mostriamo soltanto dossier verificati; le relazioni VieFerrate ancora prive di corrispondenza geografica sono in revisione e non sono pubblicate. I gradi originali restano nella scala della fonte.</p>
      </div>
      {ferrataFilters}
      {error&&<p role="alert">L'archivio delle ferrate non è al momento disponibile. Nessuna scheda non verificata è stata sostituita con dati presunti.</p>}
      {reviewedError&&<p role="alert">I nuovi dossier VieFerrate verificati non sono al momento disponibili.</p>}
      {pending?<p>Caricamento delle schede documentate…</p>:<p className="cb-location-muted-note">{matches.length+reviewedMatches.length} schede informative · la scala tecnica resta quella della fonte, senza conversioni automatiche.</p>}
      <div className="cb-ferrata-catalogue-body">
        <ul className="cb-ferrata-results">{matches.map(item=><li key={item.id}>
          <a href={ferrataHref(item.slug)}>
            <span className="cb-ferrata-grade">{item.technicalDifficulty.originalValue}</span>
            <span><strong>{item.name}</strong><small>{item.locationLabel}</small>
              <span>{formatted(tourValue(item,'distanceKm'),1)} km di giro · +{formatted(tourValue(item,'gainM'))} m · {Math.floor(tourValue(item,'durationMin')/60)} h {String(tourValue(item,'durationMin')%60).padStart(2,'0')} min</span>
              <CompletionPeople count={people.get(item.slug)}/></span>
          </a>
        </li>)}{reviewedMatches.filter(e=>!matches.some(m=>m.slug===e.slug)).map(item=><li key={item.sourceId}>
          <a href={ferrataHref(item.slug)}>
            <span className="cb-ferrata-grade">{item.facts.originalGrade||'N.D.'}</span>
            <span><strong>{item.name}</strong><small>{item.kind==='equipped_trail'?'Sentiero attrezzato':'Via ferrata'} · VieFerrate.it · posizione verificata</small>
              <span>{item.editorial.summary}</span>
              <CompletionPeople count={people.get(item.slug)}/></span>
          </a>
        </li>)}</ul>
        <section className="cb-location-section cb-ferrata-source-census" aria-label="Censimento documentale Cortina">
          <DetailSectionHeading kicker="FONTE UFFICIALE · CORTINA" title="26 documenti in verifica territoriale"/>
          <p>22 ferrate nominate nella fonte, 3 sentieri attrezzati e 1 itinerario composito.
            Sono pagine documentali <strong>di fonte</strong>: ognuna conserva il proprio
            articolo originale, le categorie e i dati del tour, senza simulare coordinate o gradi tecnici.</p>
          <ul className="cb-ferrata-results">{sourceMatches.map(item=>
            <li key={item.id}><a href={cortinaSourceHref(item.slug)}>
              <span className="cb-ferrata-grade">{'DOC'}</span>
              <span><strong>{item.name}</strong><small>{item.sourceDifficulty} · fonte Cortina Marketing</small>
                <span>{Math.floor(item.durationMin!/60)} h {String(item.durationMin!%60).padStart(2,'0')} min di giro
                  {item.gainM!==null?' · +'+formatted(item.gainM)+' m':''} · {item.startAsText||'Partenza non disponibile'}</span>
              </span>
            </a></li>)}</ul>
          <p className="cb-location-muted-note">Documenti originali della fonte, non nuove ferrate geograficamente verificate.</p>
        </section>
        <section className="cb-ferrata-map" aria-label="Mappa dei riferimenti della fonte">
          <MapContextLabel kicker="CARTOGRAFIA · PUNTI DI FONTE" title="Ferrate documentate"/>
          <button className="cb-ferrata-osm-source-toggle" type="button"
            aria-pressed={showOsmSource} onClick={()=>setShowOsmSource(value=>!value)}>
            {showOsmSource?'Nascondi':'Mostra'} tratti attrezzati mappati in OSM ({formatted(1243)})
          </button>
          {osmLoading&&<p className="cb-location-muted-note">Caricamento delle linee originali OSM…</p>}
          {osmError&&<p className="cb-location-muted-note" role="alert">L'overlay OSM non è disponibile; le schede ufficiali restano consultabili.</p>}
          <AlpineAtlasMap places={EMPTY_PLACES} kind="borgo" naturalPoints={points}
            naturalSourceLines={showOsmSource?osmSourceLines:EMPTY_SOURCE_LINES}
            onNaturalSourceLineSelect={line=>{
              const match=/^osm:way:([1-9][0-9]*)$/.exec(line.slug);
              if(match)window.open('https://www.openstreetmap.org/way/'+match[1],
                '_blank','noopener,noreferrer');
            }}
            onNaturalSelect={p=>{const href=mapLinks.get(p.slug); if(href)window.location.assign(href);}}
            height={430} caption="Punti delle schede e tratti OSM opzionali"/>
          <p className="cb-location-muted-note">I marker sono riferimenti dei tour ufficiali, non attacchi. {showOsmSource
            ?'Le linee tratteggiate sono singole way OSM originali, talvolta disconnesse o non identificate: non sono ferrate complete, ingressi o percorsi da seguire. Clicca una linea per consultare il contributo OSM.':'Attiva l’overlay per consultare separatamente i tratti OSM sorgente.'} © OpenStreetMap contributors · ODbL.</p>
        </section>
      </div>
    </main>
    <SiteFooter/>
  </div>;
}
