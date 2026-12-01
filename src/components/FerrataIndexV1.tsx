import { useState, type ReactNode } from 'react';
import { AtlasShell, IndexResultRow, IndexTemplate, V1Brand, V1Categories, V1FloatingNavigation } from '../cimabecco-v1';
import { AlpineAtlasMap, type NaturalMapPoint } from './AlpineAtlasMap';
import { ferrataHref } from '../lib/ferrataRelease';
import type { FerrataOsmSourceLine } from '../lib/ferrataOsmSource';

export type FerrataIndexV1Item = {
  id: string;
  href: string;
  title: string;
  eyebrow: string;
  summary: string;
  facts?: string;
  /** Only independently verified geographical G2 records may have a marker. */
  mapSlug?: string;
  gate: 'G0' | 'G2';
};

export type FerrataIndexV1Props = {
  items: readonly FerrataIndexV1Item[];
  total: number;
  filters: ReactNode;
  status?: ReactNode;
  mapPoints: NaturalMapPoint[];
  osmSourceLines: FerrataOsmSourceLine[];
  onOsmSourceLineSelect: (line: FerrataOsmSourceLine) => void;
  onLoadMore?: () => void;
  remaining: number;
  pending: boolean;
};

/**
 * One visual grammar for official/reviewed ferrata dossiers G2 and Cortina G0
 * documentary sources. Cortina has no verified geometry and never gets a pin.
 * OSM source ways are evidence layers, NOT a navigable complete ferrata GPX.
 */
export function FerrataIndexV1({
  items, total, filters, status, mapPoints, osmSourceLines,
  onOsmSourceLineSelect, onLoadMore, remaining, pending,
}: FerrataIndexV1Props) {
  const [hovered, setHovered] = useState<string | null>(null);
  const known = new Set(mapPoints.map(point => point.slug));
  return <AtlasShell
    layout="index"
    brand={<V1Brand />}
    categories={<V1Categories active="ferrate" />}
    floatingNavigation={<V1FloatingNavigation />}
    railLabel="Indice delle vie ferrate e degli articoli documentali"
    stageLabel="Mappa delle ferrate G2, punti di riferimento dei tour"
    railFooter={<p className="cbv1-rail__source">G2 = dossier geografico verificato; G0 = documento senza posizione verificata · <a href="/fonti-e-crediti/">Fonti e crediti</a></p>}
    stage={<div className="cbv1-explore__map">
      <AlpineAtlasMap places={[]} kind="borgo" naturalPoints={mapPoints}
        naturalSourceLines={osmSourceLines}
        onNaturalSourceLineSelect={onOsmSourceLineSelect}
        highlightedNaturalSlug={hovered}
        naturalPreviewHref={point => known.has(point.slug) ? ferrataHref(point.slug) : null}
        presentation="index" initialBasemap="topo" pitch={0} height="100%"
        caption="Riferimenti geografici dei tour G2: non sono punti di attacco delle ferrate" />
      <p className="cbv1-ferrata__stage-note">I punti rappresentano riferimenti di fonte, non attacchi o vie percorribili. I tratti OSM G0 non sono un percorso continuo.</p>
    </div>}
  >
    {status}
    <IndexTemplate
      filters={filters}
      title="FERRATE."
      description="Vie ferrate e sentieri attrezzati verificati, con gradi originali della fonte. I documenti Cortina G0 restano distinguibili e non sono una nuova identità geografica."
      headingSlot={<span className="cbv1-index__eyebrow">ATLANTE / PERCORSI ATTREZZATI</span>}
      items={items}
      getKey={item => item.id}
      emptyMessage={pending ? 'Caricamento delle schede…' : 'Nessuna ferrata corrisponde ai filtri.'}
      resultLabel={() => `${items.length.toLocaleString('it-IT')} di ${total.toLocaleString('it-IT')} risultati · G2 + documenti G0`}
      renderRow={item => <IndexResultRow
        href={item.href}
        title={item.title}
        eyebrow={item.eyebrow}
        summary={item.summary}
        facts={item.facts}
        highlighted={Boolean(item.mapSlug && item.mapSlug === hovered)}
        onHighlight={active => setHovered(active ? item.mapSlug ?? null : null)}
      />}
    />
    {onLoadMore && remaining > 0 && <button className="cbv1-index__more" type="button" onClick={onLoadMore}>
      Mostra altri risultati ({remaining.toLocaleString('it-IT')} rimanenti)
    </button>}
    <p className="cbv1-explore__source">Le descrizioni dei tour non forniscono indicazioni di sicurezza in tempo reale. Nessuna via tecnica, accesso o continuità viene dedotta dai dati G0.</p>
  </AtlasShell>;
}
