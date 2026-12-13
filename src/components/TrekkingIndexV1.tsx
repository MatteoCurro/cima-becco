import { findTitlePilotStage } from '../lib/trailStageTitlePilot';
import { AtlasIcon } from './AtlasIcon';
import { useEffect, useMemo, useState } from 'react';
import { AtlasShell, IndexResultRow, IndexTemplate, V1Brand, V1Categories, V1FloatingNavigation } from '../cimabecco-v1';
import { loadTrekkingStageTrack } from '../lib/trekkingStageGeometry';
import { AlpineAtlasMap } from './AlpineAtlasMap';
import type { AlpinePlace } from '../lib/alpinePlaces';
import type { Route } from '../types';
import type { TrekProject, TrekSourceStage } from './AlpineAtlasPage';

const NO_PLACES:AlpinePlace[]=[];
type Filter='all'|'source-stages'|'with-gpx';
type Sort='name'|'stages';

/** Separate official source stages and documented variants from OSM candidates. */
const stageOptions=(project:TrekProject):TrekSourceStage[]=>[
  ...(project.documentedStages??[]),...(project.documentedVariants??[]),
];

/** The original catalog has two INDEPENDENT evidence structures:
 * published source stages/variants and candidate OSM segment relations.
 * Never equate these or fabricate a track by joining OSM fragments. */
export function TrekkingIndexV1({
  projects,loaded,
}:{projects:readonly TrekProject[];loaded:boolean}){
  const [query,setQuery]=useState('');
  const [filter,setFilter]=useState<Filter>('all');
  const [sort,setSort]=useState<Sort>('name');
  const [limit,setLimit]=useState(36);
  const [expandedProject,setExpandedProject]=useState<string|null>(null);
  const [preview,setPreview]=useState<{project:TrekProject;stage:TrekSourceStage}|null>(null);
  const [previewRoutes,setPreviewRoutes]=useState<Route[]>([]);
  const [loadingPreview,setLoadingPreview]=useState(false);
  const stageHit=useMemo(()=>{
    const project=projects.find(item=>item.slug==='sentiero-italia');
    return project?findTitlePilotStage(project.slug,project.documentedStages,query):undefined;
  },[projects,query]);
  const rows=useMemo(()=>{
    const q=query.trim().toLocaleLowerCase('it-IT');
    return projects.filter(project=>{
      if(filter==='source-stages'&&!(project.documentedStages?.length))return false;
      if(filter==='with-gpx'&&!stageOptions(project)
        .some(stage=>Boolean(stage.geometryPath)))return false;
      return !q||(stageHit&&project.slug==='sentiero-italia')||[project.title,project.region,project.slogan,
        project.description,project.source?.provider].filter(Boolean)
        .join(' ').toLocaleLowerCase('it-IT').includes(q);
    }).sort((a,b)=>sort==='stages'?
      (b.documentedStages?.length||0)-(a.documentedStages?.length||0)||
        a.title.localeCompare(b.title,'it'):
      a.title.localeCompare(b.title,'it'));
  },[projects,query,filter,sort,stageHit]);

  // Load ONE documented stage at a time; the cached source loader validates
  // its JSON path and never creates inferred lines across missing stages.
  useEffect(()=>{
    let live=true;
    if(!preview){setPreviewRoutes([]);setLoadingPreview(false);return;}
    setLoadingPreview(true);
    setPreviewRoutes([]);
    void loadTrekkingStageTrack(preview.stage.geometryPath,preview.stage.title,
      preview.stage.gpxUrl||preview.stage.sourceUrl)
      .then(tracks=>{if(live)setPreviewRoutes(tracks);})
      .finally(()=>{if(live)setLoadingPreview(false);});
    return ()=>{live=false;};
  },[preview]);

  const filters=<div className="cbv1-trek__filters">
    <label htmlFor="cbv1-trek-search">CERCA TREKKING O REGIONE
      <input id="cbv1-trek-search" type="search" value={query} onChange={event=>{
        setQuery(event.target.value);setLimit(36);
      }} placeholder="Alta Via, Sentiero Italia…" />
    </label>
    <label htmlFor="cbv1-trek-quality">DOCUMENTAZIONE
      <select id="cbv1-trek-quality" value={filter} onChange={event=>{
        setFilter(event.target.value as Filter);setLimit(36);
      }}>
        <option value="all">Tutti · catalogo fonte</option>
        <option value="source-stages">Con tappe pubblicate dalla fonte</option>
        <option value="with-gpx">Con geometrie tappa disponibili</option>
      </select>
    </label>
    <label htmlFor="cbv1-trek-sort">ORDINA
      <select id="cbv1-trek-sort" value={sort} onChange={event=>{
        setSort(event.target.value as Sort);setLimit(36);
      }}>
        <option value="name">Nome A–Z</option>
        <option value="stages">Numero di tappe documentate</option>
      </select>
    </label>
  </div>;
  const sourceStages=(project:TrekProject)=>project.documentedStages?.length||0;
  const firstGeometry=(project:TrekProject)=>
    stageOptions(project).find(stage=>Boolean(stage.geometryPath));
  const stageHref=(project:TrekProject,stage:TrekSourceStage)=>
    import.meta.env.BASE_URL+'trekking/'+encodeURIComponent(project.slug)+'/'+encodeURIComponent(stage.slug)+'/';
  const previousStage=preview?.stage.quality?.sourceStageGraphJoinVerified?
    preview.project.documentedStages?.find(stage=>stage.slug===preview.stage.previousStageSlug):null;
  const nextStage=preview?.stage.quality?.sourceStageGraphJoinVerified?
    preview.project.documentedStages?.find(stage=>stage.slug===preview.stage.nextStageSlug):null;
  const renderStage=(project:TrekProject,stage:TrekSourceStage)=>{
    const selected=preview?.project.slug===project.slug&&
      preview.stage.sourceStageId===stage.sourceStageId;
    return <li key={stage.sourceStageId} data-source-stage-id={stage.sourceStageId}
      className={'cbv1-trek__stage-choice'+(selected?' is-selected':'')}>
      <small>{stage.type==='documented_variant'?'VARIANTE DOCUMENTATA':'TAPPA DI FONTE'} {stage.number}</small>
      <strong>{stage.title}</strong>
      {stage.from&&stage.to&&<span>{stage.from} <AtlasIcon name="arrow-right" size={14}/> {stage.to}</span>}
      {typeof stage.reportedDistanceKm==='number'&&
        <span>{stage.reportedDistanceKm.toLocaleString('it-IT',{maximumFractionDigits:1})} km · lunghezza dichiarata dalla fonte</span>}
      <div className="cbv1-trek__stage-actions">
        {stage.slug&&<a href={stageHref(project,stage)}>Scheda tappa</a>}
        {stage.geometryPath?
          <button type="button" aria-pressed={selected}
            aria-label={'Mostra GPX documentato di '+stage.title}
            onClick={()=>setPreview({project,stage})}>
            {selected?'Selezionata sulla mappa':'Mostra GPX sulla mappa'}
          </button>:
          <span>GPX non disponibile per questa tappa</span>}
      </div>
    </li>;
  };
  return <AtlasShell
    layout="index"
    className="cbv1-trekking-shell"
    brand={<V1Brand/>}
    categories={<V1Categories active="trekking"/>}
    floatingNavigation={<V1FloatingNavigation/>}
    railLabel="Indice unico delle Alte Vie e dei trekking a tappe documentati"
    stageLabel="Cartografia 2D di una singola tappa GPS verificata, quando disponibile"
    railFooter={<p className="cbv1-rail__source">Tappe pubblicate e segmenti OSM sono archivi distinti · <a href="/fonti-e-crediti/">Fonti e crediti</a></p>}
    stage={<div className="cbv1-trek__stage">
      <AlpineAtlasMap places={NO_PLACES} kind="borgo" routes={previewRoutes}
        height="100%" presentation="index" pitch={0} initialBasemap="topo"
        caption={previewRoutes.length?'TRACCIA GPX DI UNA SINGOLA TAPPA':'CARTA TOPOGRAFICA DI CONTESTO'} />
      <div className="cbv1-trek__map-caption" aria-live="polite">
        {preview?
          <>
            <small>{loadingPreview?'RECUPERO GPX DOCUMENTATO':
              previewRoutes.length?'TRACCIA DI FONTE · NON INTERO TREKKING':'GEOMETRIA NON DISPONIBILE'}</small>
            <strong>Tappa {preview.stage.number} · {preview.stage.title}</strong>
            <span>{previewRoutes.length?
              'Mostriamo soltanto la geometria associata a questa tappa; non colleghiamo arbitrariamente segmenti OSM.':
              'Non è possibile disegnare una linea verificata per questa tappa.'}</span>
            {preview.stage.slug&&<a className="cbv1-trek__detail-link"
              href={stageHref(preview.project,preview.stage)}>Apri scheda tappa <AtlasIcon name="arrow-up-right" size={14}/></a>}
            {(previousStage?.slug||nextStage?.slug)&&
              <nav className="cbv1-trek__stage-links" aria-label="Collegamenti verificati tra tappe">
                {previousStage?.slug&&<a href={stageHref(preview.project,previousStage)}>
                  <AtlasIcon name="arrow-left" size={14}/> Tappa precedente</a>}
                {nextStage?.slug&&<a href={stageHref(preview.project,nextStage)}>
                  Tappa successiva <AtlasIcon name="arrow-right" size={14}/></a>}
              </nav>}
            <button type="button" onClick={()=>setPreview(null)}>Chiudi anteprima</button>
          </>:
          <>
            <small>MAPPA / TAPPE ORIGINALI</small>
            <strong>Seleziona un trekking con GPX di fonte</strong>
            <span>La mappa non rappresenta un itinerario completo finché non esistono geometrie verificate per tutte le tappe.</span>
          </>}
      </div>
    </div>}
  >
    <IndexTemplate
      filters={filters}
      title="TREKKING."
      description="Alte Vie, cammini e percorsi a tappe. Le tappe identificate dalle fonti sono distinte dai segmenti OpenStreetMap candidati: niente collegamenti GPX, tempi o pernottamenti inventati."
      headingSlot={<div className="cbv1-trek__counts">
        <span>ATLANTE / PERCORSI / LUNGA DISTANZA</span>
        <p>{projects.length.toLocaleString('it-IT')} trekking censiti ·
          {' '}{projects.reduce((n,x)=>n+sourceStages(x),0).toLocaleString('it-IT')} tappe documentate</p>
      </div>}
      items={rows.slice(0,limit)}
      getKey={project=>project.slug}
      emptyMessage={!loaded?'Caricamento del catalogo trekking…':
        'Nessun trekking risponde ai filtri selezionati.'}
      resultLabel={()=>`${Math.min(limit,rows.length).toLocaleString('it-IT')} di ${rows.length.toLocaleString('it-IT')} trekking documentati`}
      renderRow={project=>{
        const count=sourceStages(project);
        const variants=project.documentedVariants?.length||0;
        const gpx=firstGeometry(project);
        const facts=[
          count?count+' tappe pubblicate dalla fonte':'Tappe fonte non ancora riconciliate',
          variants?variants+' varianti documentate':null,
          project.routeSlugs.length?project.routeSlugs.length+' segmenti OSM candidati':null,
        ].filter(Boolean).join(' · ');
        return <div className="cbv1-trek__row" data-trek-project={project.slug}>
          <IndexResultRow
            href={import.meta.env.BASE_URL+'trekking/'+encodeURIComponent(project.slug)+'/'}
            title={project.title}
            eyebrow={(project.region||'AREA DOCUMENTATA').toLocaleUpperCase('it-IT')+
              (count?' · TAPPE FONTE':' · CENSIMENTO')}
            summary={project.editorial?.overview||project.description}
            facts={facts}
          />
          {stageHit&&project.slug==='sentiero-italia'&&<a className="cbv1-trek__detail-link"
            href={stageHref(project,stageHit)} data-trail-title-result="true">{stageHit.title} · {stageHit.sourceStageId}</a>}
          {gpx&&<button type="button" className="cbv1-trek__preview"
            onClick={()=>setPreview({project,stage:gpx})}
            aria-label={'Mostra sulla mappa la traccia documentata della tappa '+gpx.number+' di '+project.title}>
            Mostra GPX tappa {gpx.number} sulla mappa
          </button>}
          {(count>0||variants>0)&&<button type="button" className="cbv1-trek__toggle"
            aria-expanded={expandedProject===project.slug}
            aria-controls={expandedProject===project.slug?'cbv1-trek-stages-'+project.slug:undefined}
            onClick={()=>setExpandedProject(current=>current===project.slug?null:project.slug)}>
            {expandedProject===project.slug?'Nascondi tappe e varianti':'Apri tappe documentate'}
            <AtlasIcon name={expandedProject===project.slug?'minus':'plus'} size={16}/>
          </button>}
          {expandedProject===project.slug&&<section id={'cbv1-trek-stages-'+project.slug}
            className="cbv1-trek__stage-picker" aria-label={'Tappe e varianti di '+project.title}>
            <h3>TAPPE DOCUMENTATE.</h3>
            <p>Identificativi e relazioni di fonte: le geometrie GPX sono disponibili solo dove dichiarate.</p>
            {(project.documentedStages??[]).length>0&&<ol className="cbv1-trek__stage-list">
              {project.documentedStages!.map(stage=>renderStage(project,stage))}
            </ol>}
            {(project.documentedVariants??[]).length>0&&<>
              <h4>VARIANTI DOCUMENTATE.</h4>
              <ol className="cbv1-trek__stage-list">
                {project.documentedVariants!.map(stage=>renderStage(project,stage))}
              </ol>
            </>}
            <a className="cbv1-trek__project-link"
              href={import.meta.env.BASE_URL+'trekking/'+encodeURIComponent(project.slug)+'/'}>
              Vai al dossier completo del trekking <AtlasIcon name="arrow-up-right" size={14}/>
            </a>
          </section>}
        </div>;
      }}
    />
    {rows.length>limit&&<button type="button" className="cbv1-index__more"
      onClick={()=>setLimit(n=>n+36)}>
      Mostra altri trekking ({rows.length-limit} rimanenti)
    </button>}
    <p className="cbv1-explore__source">Le tracce GPX originali delle singole tappe, quando esistono, non attestano apertura, sicurezza, condizioni attuali né disponibilità dei pernottamenti. Le relazioni OSM non sono automaticamente tappe ufficiali.</p>
  </AtlasShell>;
}
