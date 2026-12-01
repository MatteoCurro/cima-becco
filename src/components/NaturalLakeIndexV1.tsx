import { useState, type ReactNode } from 'react';
import { AtlasShell, IndexResultRow, IndexTemplate, V1Brand, V1Categories, V1FloatingNavigation } from '../cimabecco-v1';
import { AlpineAtlasMap, type NaturalMapPoint, type NaturalWaterPolygon } from './AlpineAtlasMap';
import type { AlpinePlace } from '../lib/alpinePlaces';
import type { LakeSourceCensusRecord } from '../lib/naturalLakeCensus';
import { lakeSourceLabel, lakeSourceProvider, lakeSourcePreviewHref } from '../lib/naturalLakeCensus';

const NO_PLACES:AlpinePlace[]=[];

export type LakeIndexV1Row = {
  key:string;title:string;eyebrow:string;summary:string;facts:string;
  href:string|null;
  quality:'G0'|'G1'|'G2';
  /** Actual map geometry ID, not an inferred lake identity. */
  polygonKey?:string;
  /** Actual G1 GeoNames point ID when a polygon does not exist. */
  pointSlug?:string;
  sourceKey?:string;
  photo?:{url:string;caption:string};
};
export type NaturalLakeIndexV1Props={
  rows:readonly LakeIndexV1Row[];
  total:number;
  filters:ReactNode;
  status?:ReactNode;
  polygons:NaturalWaterPolygon[];
  g1Points:NaturalMapPoint[];
  selectedSource:LakeSourceCensusRecord|null;
  onSelectSource:(key:string|null)=>void;
  onSelectPolygon:(polygon:NaturalWaterPolygon)=>void;
  onSelectPoint:(point:NaturalMapPoint)=>void;
  loaded:boolean;
  onLoadMore?:()=>void;
  remaining:number;
  counts:{g0:number;g1:number;g2:number};
};

/**
 * One index for three UNMERGED evidentiary layers:
 * G0 regional agency geometry, G1 reconciled GeoNames/Wikidata identities,
 * G2 fully reviewed canonical dossiers. Identical names do not prove identity.
 */
export function NaturalLakeIndexV1({
  rows,total,filters,status,polygons,g1Points,selectedSource,
  onSelectSource,onSelectPolygon,onSelectPoint,loaded,onLoadMore,remaining,counts,
}:NaturalLakeIndexV1Props){
  const [hovered,setHovered]=useState<LakeIndexV1Row|null>(null);
  return <AtlasShell
    layout="index"
    brand={<V1Brand />}
    categories={<V1Categories active="laghi"/>}
    floatingNavigation={<V1FloatingNavigation/>}
    filters={filters}
    railLabel="Indice unico dei laghi: censimenti G0, identità G1 e dossier G2"
    stageLabel="Cartografia reale dei laghi con perimetri distinti per gate"
    railFooter={<p className="cbv1-rail__source">G0, G1 e G2 non vengono uniti per nome o vicinanza · <a href="/fonti-e-crediti/">Fonti e crediti</a></p>}
    stage={<div className="cbv1-explore__map cbv1-lakes__stage">
      <AlpineAtlasMap places={NO_PLACES} kind="borgo" naturalPolygons={polygons}
        naturalPoints={g1Points}
        selectedPolygonSlug={selectedSource?.sourceKey || null}
        highlightedPolygonSlug={hovered?.polygonKey || null}
        highlightedNaturalSlug={hovered?.pointSlug || null}
        onNaturalPolygonSelect={onSelectPolygon}
        onNaturalSelect={onSelectPoint}
        presentation="index" initialBasemap="topo" pitch={0} height="100%"
        caption="G0: perimetri di fonte; G1: identità e punti; G2: dossier verificati"/>
      <div className="cbv1-lakes__legend" aria-label="Legenda qualità geografica">
        <span><i className="cb-lake-key-g0" aria-hidden="true"/> G0 · perimetro di fonte</span>
        <span><i className="cb-lake-key-g1" aria-hidden="true"/> G1 · identificato</span>
        <span><i className="cb-lake-key-g2" aria-hidden="true"/> G2 · dossier</span>
      </div>
      {selectedSource&&<aside className="cbv1-lakes__source-detail" aria-live="polite">
        <button type="button" className="cbv1-lakes__close" aria-label="Chiudi record di fonte"
          onClick={()=>onSelectSource(null)}>×</button>
        <small>PERIMETRO DOCUMENTALE · G0</small>
        <strong>{lakeSourceLabel(selectedSource)}</strong>
        <p>{lakeSourceProvider(selectedSource.provider)} · {selectedSource.sourceFeatureId}</p>
        <p>Identità fra archivi non verificata. Il contorno non identifica accessi, potabilità o balneabilità.</p>
        {lakeSourcePreviewHref(selectedSource)&&<a href={lakeSourcePreviewHref(selectedSource)!}>
          Apri il censimento noindex ↗</a>}
      </aside>}
    </div>}
  >
    {status}
    <IndexTemplate
      title="LAGHI."
      description="Un solo indice, tre livelli di conoscenza: perimetri regionali G0, laghi identificati G1 e dossier G2. Nessuna sponda, identità o accessibilità viene inventata."
      headingSlot={<div className="cbv1-lakes__counts">
        <span>ATLANTE / GEOGRAFIA / ACQUA</span>
        <p>{counts.g2.toLocaleString('it-IT')} G2 · {counts.g1.toLocaleString('it-IT')} G1 · {counts.g0.toLocaleString('it-IT')} G0 nei filtri</p>
      </div>}
      items={rows}
      getKey={row=>row.key}
      emptyMessage={loaded?'Nessun lago o record di fonte corrisponde ai filtri.':'Caricamento delle sorgenti verificate…'}
      resultLabel={()=>`${rows.length.toLocaleString('it-IT')} di ${total.toLocaleString('it-IT')} record, senza deduplicazioni presunte`}
      renderRow={row=><IndexResultRow
        href={row.href||undefined}
        onActivate={row.sourceKey?()=>onSelectSource(row.sourceKey!):undefined}
        actionLabel={'Evidenzia il perimetro di fonte sulla mappa: '+row.title}
        title={row.title} eyebrow={row.eyebrow}
        summary={row.summary} facts={row.facts}
        media={row.photo?<img src={row.photo.url} alt={'Fotografia verificata: '+row.title}
          decoding="async" loading="lazy"/>:undefined}
        mediaCaption={row.photo?.caption}
        highlighted={Boolean(hovered?.key===row.key||
          (row.sourceKey&&selectedSource?.sourceKey===row.sourceKey))}
        onHighlight={active=>setHovered(active?row:null)}
      />}
    />
    {onLoadMore&&remaining>0&&<button type="button" className="cbv1-index__more" onClick={onLoadMore}>
      Carica altri record ({remaining.toLocaleString('it-IT')} rimanenti)
    </button>}
    <p className="cbv1-explore__source">Una sovrapposizione di geometrie regionali, GeoNames e OpenStreetMap non certifica che due record siano lo stesso lago.</p>
  </AtlasShell>;
}
