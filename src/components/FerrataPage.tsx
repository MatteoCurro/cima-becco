import { useEffect, useMemo, useState } from 'react';
import type { AlpinePlace } from '../lib/alpinePlaces';
import { routeDetailHref } from '../lib/navigation';
import { loadFerrataRouteCatalogue, type FerrataRouteListing } from '../lib/ferrataRouteCatalogue';
import type { FerrataDossier, FerrataTourMetric } from '../lib/ferrataRelease';
import { ferrataHref, loadFerrataDossiers } from '../lib/ferrataRelease';
import { loadReviewedVieferrate, type ReviewedVieferrate } from '../lib/ferrataVieferrateReviewed';
import { loadFerrataOsmSourceLines, type FerrataOsmSourceLine } from '../lib/ferrataOsmSource';
import { cortinaSourceDocuments, cortinaSourceHref } from '../lib/ferrataCortinaSources';
import type { CortinaSourceDocument } from '../lib/ferrataCortinaSources';
import { SiteHeader, SiteFooter } from './SiteChrome';
import { DetailFacts, DetailLayout, DetailMetrics, DetailSectionHeading } from './DetailPrimitives';
import { AlpineAtlasMap } from './AlpineAtlasMap';
import { MapContextLabel } from './MapContextLabel';
import { ExploreNavigation } from './ExploreNavigation';
import { AtlasIndexWorkspace, AtlasIndexMobileSwitch } from './AtlasIndexWorkspace';
import { ClimbingVectorCover } from './ClimbingVectorCover';
import { FerrataConnections } from './FerrataConnections';
import { FaIcon, type FaIconName } from './FaIcon';
import { AtlasCompletionButton } from './AtlasCompletion';
import { usePageTitle } from '../lib/pageTitle';
import '../alpineAtlas.css';
import '../alpineExplore.css';
import '../locationProfile.css';
import './refugeProfile.css';
import './ferrataPage.css';

const EMPTY_PLACES: AlpinePlace[]=[];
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
    reason:'Grado tecnico originale '+original+': non significa ferrata priva di esposizione o rischi.',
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
function FerrataDetail({entry}:{entry:FerrataDossier}){
  const point=entry.geo.point;
  const mood=ironico(entry);
  const source=ferrataSource(entry);
  return <div className="cb-explore-page">
    <SiteHeader sticky/>
    <main className="cb-explore-detail-shell">
      <DetailLayout backHref={import.meta.env.BASE_URL+'ferrate/'}
        backLabel="Tutte le ferrate"
        sidebarLabel={'Riferimento geografico ufficiale · '+entry.name}
        className="cb-ferrata-profile"
        sidebar={<section className="cb-location-side-map" aria-label="Mappa del riferimento della scheda ufficiale">
          <MapContextLabel kicker="PUNTO DI FONTE · NON ATTACCO" title={entry.name}/>
          <AlpineAtlasMap places={EMPTY_PLACES} kind="borgo"
            selectedPoint={{lat:point.lat,lng:point.lng,name:entry.name,icon:'⚑'}}
            height="100%" caption={'Riferimento geografico della scheda '+entry.name}/>
          <p className="cb-location-muted-note cb-ferrata-map-warning">
            Questo punto proviene dalla scheda dell'intero itinerario: non identifica l'attacco,
            l'uscita o una linea di ferrata. Nessuna connessione pedonale è calcolata da questa posizione.
          </p>
        </section>}>
        <header className="cb-location-hero">
          <div className="cb-location-hero-copy">
            <span className="cb-atlas-kind">VIA FERRATA · DOSSIER INFORMATIVO G2</span>
            <h1>{entry.name}</h1>
            <p className="cb-location-lead">{entry.shortSummary}</p>
            <p className="cb-location-muted-note">{entry.locationLabel}</p>
            <DetailMetrics items={tours(entry)} label="Metriche e grado riportati dall'ente"/>
            <div className="cb-ferrata-ironic" aria-label="Soprannome ironico, non difficoltà ufficiale">
              <strong>{mood.label}</strong><p>{mood.reason}</p>
            </div>
            <AtlasCompletionButton kind="ferrata" entityId={entry.slug} name={entry.name}/>
            <div className="cb-location-actions">
              <a className="cb-location-action-primary" href={source.url} target="_blank"
                rel="noopener noreferrer">CONSULTA LA SCHEDA UFFICIALE ↗</a>
            </div>
          </div>
        </header>
        <FerrataSection kicker="01 / LA FERRATA" title="Caratteristiche e contesto" icon="route">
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
        </FerrataSection>
        <FerrataSection kicker="02 / AVVICINAMENTO" title="Come si raggiunge la zona della ferrata" icon="person-hiking">
          <p>{entry.approachDescription}</p>
          <p className="cb-location-muted-note">Descrizione editoriale verificata nella fonte; non è un percorso di routing né sostituisce la cartografia escursionistica aggiornata.</p>
        </FerrataSection>
        <FerrataSection kicker="03 / RIENTRO" title="Discesa e alternative documentate" icon="map">
          <p>{entry.returnDescription}</p>
          <p className="cb-location-muted-note">Non è disponibile una geometria autonoma verificata per concatenare avvicinamento, ferrata e rientro.</p>
        </FerrataSection>
        <FerrataSection kicker="04 / TERRITORIO" title="Rifugi e luoghi citati nella guida" icon="location-dot">
          <ul className="cb-ferrata-places">{entry.sourceNamedPlaces.map(place=>
            <li key={place.name}><strong>{place.name}</strong><span>{nameOfRole(place.role)}</span></li>)}</ul>
          <p className="cb-location-muted-note">Luoghi nominati dalla fonte del percorso: non sono collegamenti verificati alle schede dell'Atlante, né garanzie di accessibilità, apertura o pernottamento.</p>
          {entry.documentedAlternativeTours.length>0&&
            <div className="cb-ferrata-alternative-tours">
              <h3>Altri giri documentati della stessa ferrata</h3>
              <p>Le schede qui riportate descrivono <strong>percorsi di accesso differenti alla stessa via</strong>, non altre ferrate o tracce automaticamente equivalenti.</p>
              {entry.documentedAlternativeTours.map(t=>
                <p key={t.sourceTourId}><a href={t.sourceUrl} target="_blank" rel="noopener noreferrer">
                  Consulta il giro alternativo ufficiale {t.sourceTourId} ↗</a></p>)}
            </div>}
        </FerrataSection>
        <FerrataSection kicker="05 / SICUREZZA" title="Prima di metterti in marcia" icon="circle-question">
          <p>{entry.planning}</p>
          <p className="cb-ferrata-critical"><strong>CONDIZIONI DA VERIFICARE.</strong> Il dossier non certifica apertura, integrità di cavi e ancoraggi, presenza di neve, percorribilità o disponibilità degli impianti. Consulta la fonte e le comunicazioni locali aggiornate, usa equipaggiamento da ferrata adeguato alle competenze e valuta l'aiuto di una guida alpina.</p>
          <p>Fonte descrittiva e metrica: <a href={source.url} target="_blank" rel="noopener noreferrer">{source.provider}</a>. Per attribuzioni e provenienza consulta <a href={import.meta.env.BASE_URL+'fonti-e-crediti/'}>Fonti e crediti</a>.</p>
        </FerrataSection>
        <FerrataConnections lat={point.lat} lng={point.lng} slug={entry.slug}/>
      </DetailLayout>
    </main>
    <SiteFooter/>
  </div>;
}

/** Reviewed VieFerrate dossier: original editorial narrative, exact geographic role. */
function ReviewedFerrataDetail({entry}:{entry:ReviewedVieferrate}){
  const geo=entry.geo;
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
  return <div className="cb-explore-page">
    <SiteHeader sticky/>
    <main className="cb-explore-detail-shell">
      <DetailLayout backHref={import.meta.env.BASE_URL+'ferrate/'}
        backLabel="Tutte le ferrate" className="cb-ferrata-profile"
        sidebarLabel={'Riferimento verificato · '+entry.name}
        sidebar={<section className="cb-location-side-map" aria-label="Mappa del luogo documentato">
          <MapContextLabel kicker="COORDINATA DOCUMENTATA" title={entry.name}/>
          <AlpineAtlasMap places={EMPTY_PLACES} kind="borgo"
            selectedPoint={{lat:geo.lat,lng:geo.lng,name:entry.name,icon:'⚑'}}
            height="100%" caption={positionDescription}/>
          <p className="cb-location-muted-note cb-ferrata-map-warning">{positionDescription}.
            Un riferimento cartografico non è una traccia percorribile e non certifica l'integrità delle attrezzature.</p>
        </section>}>
        <header className="cb-location-hero"><div className="cb-location-hero-copy">
          <span className="cb-atlas-kind">{entry.kind==='equipped_trail'?'SENTIERO ATTREZZATO':'VIA FERRATA'} · DOSSIER INFORMATIVO G2</span>
          <h1>{entry.name}</h1>
          <p className="cb-location-lead">{entry.editorial.summary}</p>
          <AtlasCompletionButton kind="ferrata" entityId={entry.slug} name={entry.name}/>
          <div className="cb-location-actions">
            <a className="cb-location-action-primary" href={entry.sourceUrl}
              target="_blank" rel="noopener noreferrer">CONSULTA LA RELAZIONE ORIGINALE ↗</a>
          </div>
        </div></header>
        <FerrataSection kicker="01 / PERCORSO" title="Caratteristiche della ferrata" icon="route">
          <p>{entry.editorial.ferrata}</p><DetailFacts rows={facts}/>
        </FerrataSection>
        <FerrataSection kicker="02 / AVVICINAMENTO" title="Accesso e avvicinamento" icon="person-hiking">
          <p>{entry.editorial.approach}</p>
        </FerrataSection>
        <FerrataSection kicker="03 / RIENTRO" title="Discesa e rientro" icon="map">
          <p>{entry.editorial.return}</p>
        </FerrataSection>
        <FerrataSection kicker="04 / PREPARAZIONE" title="Informazioni per pianificare" icon="circle-question">
          {entry.editorial.planning&&<p>{entry.editorial.planning}</p>}
          <p className="cb-ferrata-critical"><strong>CONDIZIONI DA VERIFICARE.</strong>
            Queste informazioni non garantiscono apertura, sicurezza, percorribilità o stato
            attuale di cavi, staffe e ancoraggi. Controlla avvisi locali e attrezzatura necessaria.</p>
          <p>Fonte storica: <a href={entry.sourceUrl} target="_blank" rel="noopener noreferrer">VieFerrate.it</a>.
            Per attribuzioni e licenze consulta <a href={import.meta.env.BASE_URL+'fonti-e-crediti/'}>Fonti e crediti</a>.</p>
        </FerrataSection>
        <FerrataConnections lat={geo.lat} lng={geo.lng} slug={entry.slug}/>
      </DetailLayout>
    </main>
    <SiteFooter/>
  </div>;
}

/** Source-document preview, deliberately NOT a geographically identified G1 ferrata. */
function CortinaSourceDetail({entry}:{entry:CortinaSourceDocument}){
  const hours=(v:number)=>Math.floor(v/60)+' h '+String(v%60).padStart(2,'0')+' min';
  return <div className="cb-explore-page">
    <SiteHeader sticky/>
    <main className="cb-explore-detail-shell">
      <DetailLayout backHref={import.meta.env.BASE_URL+'ferrate/'}
        backLabel="Tutte le ferrate e le fonti"
        sidebarLabel={'Fonte documentale Cortina · '+entry.name}
        className="cb-ferrata-profile"
        sidebar={<section className="cb-location-side-map" aria-label="Localizzazione non ancora verificata">
          <MapContextLabel kicker="CENSIMENTO DELLA FONTE · NON TRACCIA" title="Geografia in verifica"/>
          <div className="cb-location-muted-note cb-ferrata-map-warning">
            La fonte indica il luogo di partenza del <strong>tour completo</strong>, ma non fornisce
            coordinate riconciliate dell'attacco della ferrata. Non posizioniamo marker arbitrari
            e non generiamo percorsi o collegamenti a sentieri e rifugi.
          </div>
          <p><a href={entry.sourceUrl} target="_blank" rel="noopener noreferrer">Consulta l'articolo ufficiale Cortina ↗</a></p>
        </section>}>
        <header className="cb-location-hero"><div className="cb-location-hero-copy">
          <span className="cb-atlas-kind">ARCHIVIO FONTI · G0 · NON INDICIZZATO</span>
          <h1>{entry.name}</h1>
          <p className="cb-location-lead">Documento verificato nel catalogo Cortina Dolomiti. I dati indicati
            appartengono al giro pubblicato dalla fonte: non certificano il grado tecnico, lo sviluppo dei cavi
            né la percorribilità.</p>
          <p className="cb-location-muted-note">{entry.sourceRegionalContext}</p>
          <DetailMetrics label="Metriche dichiarate dalla fonte" items={[
            {label:'Difficoltà · categoria Cortina',value:entry.sourceDifficulty},
            {label:'Durata giro completo',value:hours(entry.durationMin!)},
            {label:'Dislivello positivo · giro',value:entry.gainM!==null?formatted(entry.gainM)+' m':'Non disponibile'},
            {label:'Quota riportata',value:entry.altitudeM!==null?formatted(entry.altitudeM)+' m':'Non disponibile'},
          ]}/>
          <div className="cb-location-actions"><a className="cb-location-action-primary"
            href={entry.sourceUrl} target="_blank" rel="noopener noreferrer">
            LEGGI LA FONTE UFFICIALE ↗</a></div>
        </div></header>
        <FerrataSection kicker="01 / FONTE" title="Dati dichiarati per il tour" icon="route">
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
        </FerrataSection>
        <FerrataSection kicker="02 / RIFERIMENTI" title="Luoghi citati dalla fonte" icon="person-hiking">
          <DetailFacts rows={[
            {label:'Partenza del tour (testo)',value:entry.startAsText||'Non disponibile'},
            {label:'Arrivo del tour (testo)',value:entry.endAsText||'Non disponibile'},
          ]}/>
          {entry.namedPlaceMentions.some(p=>p.role==='source_named_support_place')&&
            <ul className="cb-ferrata-places">{entry.namedPlaceMentions
              .filter(p=>p.role==='source_named_support_place').map((p,i)=>
                <li key={p.name+i}><strong>{p.name}</strong><span>Luogo d'appoggio citato</span></li>)}</ul>}
          <p className="cb-location-muted-note">Nessun collegamento percorribile o identità di rifugio è
            desunto dal solo nome. Partenza/arrivo descrivono il giro turistico, non l'attacco tecnico.</p>
        </FerrataSection>
        <FerrataSection kicker="03 / QUALITÀ" title="Verifiche ancora necessarie" icon="circle-question">
          <p>Documento originale riconciliato con l'indice della fonte. Non è ancora un dossier
            geografico G1 né una scheda tecnica G2: mancano posizione fisica del tracciato,
            verifica delle relazioni e, quando non presente, grado tecnico nella relativa scala.</p>
          <p className="cb-ferrata-critical">Le informazioni non certificano apertura, condizioni dei cavi,
            manutenzione, esposizione attuale, innevamento o sicurezza.
            Prima di andare consulta sempre le indicazioni locali aggiornate.</p>
          <p>Fonte: <a href={entry.sourceUrl} target="_blank" rel="noopener noreferrer">
            Cortina Marketing · articolo originale</a>. <a href={import.meta.env.BASE_URL+'fonti-e-crediti/'}>
            Fonti e crediti</a>.</p>
        </FerrataSection>
        <FerrataSection kicker="04 / ALTRE FONTI" title="Altri documenti del censimento" icon="book-open">
          <p className="cb-location-muted-note">Documenti della stessa raccolta editoriale,
            non relazioni geografiche verificate: nessuna distanza o accesso è stato dedotto.</p>
          <div className="cb-nearby-entities-grid">
            {cortinaSourceDocuments.filter(other=>other.id!==entry.id)
              .sort((a,b)=>Number(b.sourceRegionalContext===entry.sourceRegionalContext)-
                Number(a.sourceRegionalContext===entry.sourceRegionalContext))
              .slice(0,4).map(other=><a key={other.id} className="cb-nearby-entity" href={cortinaSourceHref(other.slug)}>
                <span className="cb-nearby-entity-icon"><FaIcon name="book-open" size={20}/></span>
                <span className="cb-nearby-entity-content"><small>Archivio Cortina · G0</small>
                  <strong>{other.name}</strong><span>Consulta il documento</span></span>
                <span className="cb-nearby-entity-open" aria-hidden="true">↗</span>
              </a>)}
          </div>
          <a href={import.meta.env.BASE_URL+'ferrate/'}>Esplora tutte le ferrate e i documenti ↗</a>
        </FerrataSection>
      </DetailLayout>
    </main>
    <SiteFooter/>
  </div>;
}

/** Intestazione a icone e gerarchie identica a quella dei moduli rifugio. */
function FerrataSection({kicker,title,icon,children}:{
  kicker:string;title:string;icon:FaIconName;children:import('react').ReactNode;
}){
  return <section className="cb-location-section cb-refuge-block cb-detail-group cb-ferrata-section">
    <div className="cb-refuge-block-heading">
      <span className="cb-refuge-block-icon"><FaIcon name={icon} size={20}/></span>
      <div><span>{kicker}</span><h2>{title}</h2></div>
    </div>{children}
  </section>;
}

/** Card con la stessa struttura di Rifugi/Paesi; solo il markup dei fatti è specialistico. */
function FerrataIndexCard({href,name,kind,grade,meta,summary,stats}:{
  href:string;name:string;kind:string;grade?:string|null;meta:string;summary?:string;
  stats?:readonly {label:string;value:string}[];
}){
  return <li className="cb-explore-card cb-ferrata-index-card">
    <a className="cb-explore-card-select cb-ferrata-card-link" href={href}>
      <span className="cb-place-visual cb-ferrata-cover">
        <ClimbingVectorCover variant="trail"/>
        <span className="cb-visual-caption">SEGNAPOSTO ILLUSTRATO</span>
      </span>
      <span className="cb-explore-card-body">
        <span className="cb-explore-card-kicker"><FaIcon name="route" size={14}/>{kind}</span>
        <strong className="cb-explore-card-name">{name}</strong>
        <span className="cb-explore-card-meta">{meta}</span>
        {summary&&<span className="cb-ferrata-card-summary">{summary}</span>}
        <span className="cb-explore-card-facts">
          <span><strong>{grade||'n.d.'}</strong><small>Grado fonte</small></span>
          {stats?.filter(item=>Boolean(item.value)).map(item=><span key={item.label}>
            <strong>{item.value}</strong><small>{item.label}</small>
          </span>)}
        </span>
      </span>
    </a>
    <a className="cb-explore-card-detail" href={href}>Apri scheda <span aria-hidden="true">↗</span></a>
  </li>;
}

export function FerrataPage(){
  const [entries,setEntries]=useState<FerrataDossier[]>([]);
  const [reviewed,setReviewed]=useState<ReviewedVieferrate[]>([]);
  const [reviewedPending,setReviewedPending]=useState(true);
  const [reviewedError,setReviewedError]=useState(false);
  const [pending,setPending]=useState(true);
  const [error,setError]=useState(false);
  const [query,setQuery]=useState('');
  const [routeEntries,setRouteEntries]=useState<FerrataRouteListing[]>([]);
  const [mobileTab,setMobileTab]=useState<'list'|'map'>('list');
  const [limit,setLimit]=useState(48);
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
    let active=true;
    void loadFerrataRouteCatalogue().then(routes=>{
      if(active)setRouteEntries(routes);
    }).catch(()=>{});
    return ()=>{active=false;};
  },[]);
  useEffect(()=>{setLimit(48);},[query,grade]);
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
  const availableGrades=useMemo(()=>[...new Set([...entries.map(e=>e.technicalDifficulty.originalValue),...reviewed.map(e=>e.facts.originalGrade||''),...routeEntries.map(e=>e.factsUsed.viaFerrataScale||e.factsUsed.caiDifficulty||'')].filter(Boolean))].sort((a,b)=>a.localeCompare(b)),[entries,reviewed,routeEntries]);
  const matches=useMemo(()=>entries.filter(e=>
    (!grade||e.technicalDifficulty.originalValue===grade) &&
    (!query.trim()||[e.name,e.locationLabel,e.shortSummary,...e.aliases.map(a=>a.value)]
      .some(t=>t.toLocaleLowerCase('it-IT').includes(query.trim().toLocaleLowerCase('it-IT'))))
  ),[entries,query,grade]);
  const reviewedMatches=useMemo(()=>reviewed.filter(e=>
    (!grade||e.facts.originalGrade===grade) &&
    (!query.trim()||[e.name,e.editorial.summary,e.editorial.approach]
      .some(t=>t.toLocaleLowerCase('it-IT').includes(query.trim().toLocaleLowerCase('it-IT'))))
  ),[reviewed,query,grade]);
  const routeMatches=useMemo(()=>routeEntries.filter(e=>
    (!grade||(e.factsUsed.viaFerrataScale||e.factsUsed.caiDifficulty)===grade) &&
    (!query.trim()||[e.name,e.narrative,e.factsUsed.trailRef||'']
      .some(t=>t.toLocaleLowerCase('it-IT').includes(query.trim().toLocaleLowerCase('it-IT'))))
  ),[routeEntries,query,grade]);
  const sourceMatches=useMemo(()=>cortinaSourceDocuments.filter(item=>
    !query.trim()||[item.name,item.sourceRegionalContext,item.startAsText||'',
      item.endAsText||'',item.supportPlacesAsText||''].some(t=>
        t.toLocaleLowerCase('it-IT').includes(query.trim().toLocaleLowerCase('it-IT')))),[query]);
  const points=useMemo(()=>[
    ...matches.map(e=>({slug:e.slug,name:e.name,lat:e.geo.point.lat,lng:e.geo.point.lng,
      subtype:'ferrata_tour_reference_point'})),
    ...reviewedMatches.filter(e=>!matches.some(m=>m.slug===e.slug)).map(e=>({
      slug:e.slug,name:e.name,lat:e.geo.lat,lng:e.geo.lng,subtype:'ferrata_tour_reference_point'})),
    ...routeMatches.map(route=>({
      slug:'route-'+route.routeSlug,name:route.name,
      lat:route.position.lat,lng:route.position.lng,
      subtype:'equipped_trail_route_geometry_reference',
    })),
  ],[matches,reviewedMatches,routeMatches]);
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

  const visibleReviewed=reviewedMatches.filter(e=>!matches.some(m=>m.slug===e.slug));
  const resultCount=matches.length+visibleReviewed.length+routeMatches.length;
  const shownCount=Math.min(limit,resultCount);
  const number=(n:number)=>n.toLocaleString('it-IT');
  const mapSelect=(slug:string)=>{
    const route=routeMatches.find(r=>'route-'+r.routeSlug===slug);
    window.location.assign(route?routeDetailHref(route.routeSlug,'curated'):ferrataHref(slug));
  };
  return <div className="cb-explore-page cb-ferrata-list">
    <div className="cb-explore-screen">
      <SiteHeader sticky/>
      <ExploreNavigation active="ferrate">
        <label className="cb-browse-sort">Grado originale
          <select aria-label="Grado della fonte" value={grade} onChange={event=>setGrade(event.target.value)}>
            <option value="">Tutti i gradi</option>
            {availableGrades.map(value=><option key={value} value={value}>{value}</option>)}
          </select>
        </label>
        <span className="cb-browse-count">{number(resultCount)} ferrate e attrezzati</span>
      </ExploreNavigation>
      <AtlasIndexWorkspace mobileTab={mobileTab}>
        <section className="cb-explore-list" aria-label="Elenco vie ferrate e itinerari attrezzati">
          <div className="cb-explore-list-head">
            <label className="cb-explore-search">Cerca per nome e zona
              <input type="search" value={query} onChange={event=>setQuery(event.target.value)}
                placeholder="Cerca ferrate, sentieri attrezzati, rifugi…"/>
            </label>
          </div>
          <div className="cb-explore-result-header">
            <h1>{number(resultCount)} ferrate <span>e itinerari attrezzati</span></h1>
            <p>Seleziona un elemento per aprire il dossier. Le tracce senza grado restano consultabili.</p>
          </div>
          {error&&<p role="alert">Il catalogo dei dossier ufficiali non è disponibile. Nessun record non verificato lo sostituisce.</p>}
          {reviewedError&&<p role="alert">I dossier VieFerrate verificati non sono disponibili.</p>}
          {pending||reviewedPending?<p role="status">Caricamento delle schede documentate…</p>:null}
          {!pending&&!reviewedPending&&resultCount===0&&
            <div className="cb-explore-empty"><strong>Nessun risultato.</strong>
              <p>Prova un altro nome o rimuovi il filtro del grado.</p>
              <button type="button" onClick={()=>{setQuery('');setGrade('');}}>Mostra tutti</button>
            </div>}
          <ul className="cb-explore-grid cb-ferrata-index-grid">
            {matches.slice(0,limit).map(item=><FerrataIndexCard key={item.id}
              href={ferrataHref(item.slug)} name={item.name} kind="VIA FERRATA · G2"
              grade={item.technicalDifficulty.originalValue} meta={item.locationLabel}
              summary={item.shortSummary}
              stats={[{label:'Giro · km',value:formatted(tourValue(item,'distanceKm'),1)},
                {label:'Salita · m',value:'+'+formatted(tourValue(item,'gainM'))}]}/>)}
            {visibleReviewed.slice(0,Math.max(0,limit-matches.length)).map(item=><FerrataIndexCard
              key={item.sourceId} href={ferrataHref(item.slug)} name={item.name}
              kind={item.kind==='equipped_trail'?'SENTIERO ATTREZZATO · G2':'VIA FERRATA · G2'}
              grade={item.facts.originalGrade} meta="Posizione documentata · dossier storico"
              summary={item.editorial.summary}/>)}
            {routeMatches.slice(0,Math.max(0,limit-matches.length-visibleReviewed.length)).map(item=>{
              return <FerrataIndexCard key={'route:'+item.routeSlug}
                href={routeDetailHref(item.routeSlug,'curated')} name={item.name}
                kind={item.classificationEvidence==='inferred'?'TIPOLOGIA DA VERIFICARE · TRACCIA':item.kind==='attrezzato'?'SENTIERO ATTREZZATO · TRACCIA':'FERRATA · TRACCIA'}
                grade={item.factsUsed.viaFerrataScale||item.factsUsed.caiDifficulty}
                meta="Traccia catalogata · posizione sulla geometria di fonte"
                summary={item.narrative}
                stats={[{label:'Traccia · km',value:item.factsUsed.distanceM!==null?formatted(item.factsUsed.distanceM/1000,1):'n.d.'},
                  {label:'Salita · m',value:item.factsUsed.gainM===null?'n.d.':'+'+formatted(item.factsUsed.gainM)}]}/>;
            })}
          </ul>
          {resultCount>shownCount&&<button type="button" className="cb-explore-more"
            onClick={()=>setLimit(current=>current+48)}>
            Mostra altri {Math.min(48,resultCount-shownCount)} elementi ↓
          </button>}
          <section className="cb-ferrata-source-census cb-location-section" aria-label="Documenti Cortina non riconciliati">
            <DetailSectionHeading kicker="ARCHIVIO DOCUMENTALE · G0" title="Fonti Cortina da riconciliare"
              description="26 articoli storici consultabili, ma non altrettante nuove ferrate certificate. Senza coordinate verificate non compaiono sulla mappa né nella sitemap."/>
            <ul className="cb-explore-grid cb-ferrata-index-grid">
              {sourceMatches.map(item=><FerrataIndexCard key={item.id}
                href={cortinaSourceHref(item.slug)} name={item.name}
                kind={item.tourKind==='equipped_trail_g0'?'SENTIERO ATTREZZATO · FONTE G0':'DOCUMENTO DI FONTE · G0'}
                grade={null} meta={item.sourceDifficulty+' · Cortina Marketing'}
                summary={'Durata giro: '+Math.floor(item.durationMin!/60)+' h '+String(item.durationMin!%60).padStart(2,'0')+
                  ' min'+(item.startAsText?' · Partenza dichiarata: '+item.startAsText:'')}/>)}
            </ul>
          </section>
          <p className="cb-explore-source">
            I dossier G2 e le tracce cartografiche restano entità distinte finché un'identità condivisa non sia verificata.
            Una traccia non certifica attrezzatura, accesso o condizioni attuali. Le immagini illustrative non sono foto della ferrata.
          </p>
        </section>
        <section className="cb-explore-map-panel cb-ferrata-map-panel" aria-label="Mappa ferrate e sentieri attrezzati">
          <AlpineAtlasMap places={EMPTY_PLACES} kind="borgo" naturalPoints={points}
            fitNaturalPoints naturalSourceLines={showOsmSource?osmSourceLines:[]}
            fitNaturalSourceLines={showOsmSource}
            onNaturalSourceLineSelect={line=>{
              const match=/^osm:way:([1-9][0-9]*)$/.exec(line.slug);
              if(match)window.open('https://www.openstreetmap.org/way/'+match[1],'_blank','noopener,noreferrer');
            }}
            onNaturalSelect={p=>mapSelect(p.slug)}
            height="100%" caption="Riferimenti di fonte e tracce catalogate: non indicano necessariamente l'attacco"/>
          <div className="cb-ferrata-map-tools">
            <MapContextLabel kicker="CARTOGRAFIA / FERRATE" title="Esplora sul territorio"
              detail={number(points.length)+' punti catalogati'}/>
            <button className="cb-ferrata-osm-source-toggle" type="button"
              aria-pressed={showOsmSource} onClick={()=>setShowOsmSource(value=>!value)}>
              {showOsmSource?'Nascondi':'Mostra'} i tratti OSM di fonte · G0
            </button>
            {showOsmSource&&<p>Segmenti OSM sorgente G0, non ferrate complete né
              percorsi verificati da seguire. © OpenStreetMap contributors · ODbL.</p>}
            {osmLoading&&<p>Caricamento segmenti OSM…</p>}
            {osmError&&<p role="alert">Overlay OSM non disponibile.</p>}
          </div>
        </section>
        <AtlasIndexMobileSwitch mobileTab={mobileTab} onChange={setMobileTab}/>
      </AtlasIndexWorkspace>
    </div>
    <SiteFooter/>
  </div>;
}
