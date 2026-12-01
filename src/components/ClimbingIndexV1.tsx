import type { ReactNode } from 'react';
import { AtlasShell, IndexTemplate, IndexResultRow, V1Brand, V1Categories, V1FloatingNavigation } from '../cimabecco-v1';

/**
 * Adapter di sola presentazione: i dati, filtri, map hover, coordinate e link
 * canonici continuano a essere gestiti da ClimbingCuratedPage.
 */
export type ClimbingV1IndexItem = {
  id: string;
  href: string;
  title: string;
  eyebrow: string;
  summary?: string;
  facts?: string[];
  cover?: { src: string; alt: string; caption?: string };
};

export type ClimbingIndexV1Props = {
  items: readonly ClimbingV1IndexItem[];
  totalFiltered: number;
  filters: ReactNode;
  map: ReactNode;
  status?: ReactNode;
  afterList?: ReactNode;
  selectedId: string | null;
  onHighlight: (id: string | null) => void;
  onLoadMore?: () => void;
  remainingCount?: number;
};

export function ClimbingIndexV1({
  items, totalFiltered, filters, map, status, afterList,
  selectedId, onHighlight, onLoadMore, remainingCount = 0,
}: ClimbingIndexV1Props) {
  return (
    <AtlasShell
      layout="index"
      brand={<V1Brand />}
      categories={<V1Categories active="falesie" />}
      floatingNavigation={<V1FloatingNavigation />}
      stage={map}
      stageLabel="Mappa topografica delle falesie"
      railLabel="Indice delle falesie e relativi filtri"
      railFooter={<p className="cbv1-rail__source">Coordinate delle falesie, non indicazioni di accesso · <a href="/fonti-e-crediti/">Fonti e crediti</a></p>}
    >
      {status}
      <IndexTemplate
        filters={filters}
        title="Falesie."
        description="Pareti, settori e vie dell'Atlante. Filtra le falesie, osserva i punti sulla mappa e apri il dossier verificato."
        headingSlot={<span className="cbv1-index__eyebrow">ATLANTE / ARRAMPICATA</span>}
        items={items}
        getKey={(item) => item.id}
        resultLabel={() => `${items.length.toLocaleString('it-IT')} di ${totalFiltered.toLocaleString('it-IT')} falesie visibili`}
        renderRow={(item) => <IndexResultRow
          href={item.href}
          title={item.title}
          eyebrow={item.eyebrow}
          summary={item.summary}
          facts={item.facts?.join('  ·  ')}
          media={item.cover ? <img src={item.cover.src} alt={item.cover.alt} loading="lazy"
            decoding="async" onError={event => {event.currentTarget.style.display = 'none';}} /> : null}
          mediaCaption={item.cover?.caption}
          highlighted={selectedId === item.id}
          onHighlight={active => onHighlight(active ? item.id : null)}
        />}
      />
      {remainingCount > 0 && onLoadMore && <button className="cbv1-index__more"
        type="button" onClick={onLoadMore}>Carica altre falesie ({remainingCount.toLocaleString('it-IT')})</button>}
      {afterList}
    </AtlasShell>
  );
}
