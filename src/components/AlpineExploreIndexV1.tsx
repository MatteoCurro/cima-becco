import { AtlasIcon } from './AtlasIcon';
import { useState, type ReactNode } from 'react';
import { AtlasShell, IndexResultRow, IndexTemplate, V1Brand, V1Categories, V1FloatingNavigation } from '../cimabecco-v1';
import { AlpineAtlasMap } from './AlpineAtlasMap';
import { AlpinePlaceVisual } from './AlpinePlaceVisual';
import { alpinePlaceLink, type AlpinePlace } from '../lib/alpinePlaces';

export type AlpineExploreSection = 'rifugi' | 'bivacchi' | 'paesi';

/**
 * Adapter visivo del catalogo AlpinePlace esistente. Rifugi, bivacchi e paesi
 * condividono la stessa shell dell'indice falesie; nessun importatore duplicato.
 * L'Atlante conserva un solo oggetto mappa tra filtri, hover e selezione.
 */
export type AlpineExploreIndexV1Props = {
  section: AlpineExploreSection;
  kind: AlpinePlace['kind'];
  title: string;
  description: string;
  singular: string;
  items: readonly AlpinePlace[];
  mapPlaces: AlpinePlace[];
  total: number;
  loaded: boolean;
  filters: ReactNode;
  selectedPlace: AlpinePlace | null;
  onSelect: (place: AlpinePlace) => void;
  onClearSelected: () => void;
  onLoadMore?: () => void;
  remaining: number;
};

function categoryLabel(place: AlpinePlace): string {
  return place.kind === 'borgo' ? 'PAESE' :
    place.kind === 'bivacco' ? (place.shelterTypeLabel?.toLocaleUpperCase('it-IT') || 'BIVACCO') : 'RIFUGIO';
}

function facts(place: AlpinePlace): string {
  return [
    ...(place.elevationM != null ? [place.elevationM.toLocaleString('it-IT') + ' m s.l.m.'] : []),
    ...(place.capacity != null ? [place.capacity.toLocaleString('it-IT') + ' posti dichiarati'] : []),
    ...(place.quality?.gate ? [place.quality.gate] : []),
  ].join(' · ');
}

export function AlpineExploreIndexV1({
  section, kind, title, description, singular, items, mapPlaces, total, loaded, filters,
  selectedPlace, onSelect, onClearSelected, onLoadMore, remaining,
}: AlpineExploreIndexV1Props) {
  const [hoveredSlug, setHoveredSlug] = useState<string | null>(null);
  return <AtlasShell
    layout="index"
    brand={<V1Brand />}
    categories={<V1Categories active={section} />}
    floatingNavigation={<V1FloatingNavigation />}
    railLabel={'Indice e filtri: ' + section}
    stageLabel={'Mappa topografica: ' + section}
    railFooter={<p className="cbv1-rail__source">Schede documentate, fonti dichiarate · <a href="/fonti-e-crediti/">Fonti e crediti</a></p>}
    stage={<div className="cbv1-explore__map">
      <AlpineAtlasMap places={mapPlaces}
        kind={kind} selected={selectedPlace} height="100%"
        highlightedPlaceSlug={hoveredSlug} onSelect={onSelect} initialBasemap="topo" pitch={0}/>
      {selectedPlace && <aside className="cbv1-explore__preview" aria-label={'Selezionato: ' + selectedPlace.name}>
        <button type="button" className="cbv1-explore__preview-close" aria-label="Chiudi anteprima"
          onClick={onClearSelected}><AtlasIcon name="close" size={16}/></button>
        <span className="cbv1-explore__preview-eyebrow">{categoryLabel(selectedPlace)}</span>
        <strong>{selectedPlace.name}</strong>
        <a href={alpinePlaceLink(selectedPlace)}>Apri scheda completa <AtlasIcon name="arrow-up-right" size={14}/></a>
      </aside>}
    </div>}
  >
    <IndexTemplate
      filters={filters}
      title={title}
      description={description}
      headingSlot={<span className="cbv1-index__eyebrow">ATLANTE / ESPLORAZIONE</span>}
      items={items}
      getKey={item => item.slug}
      emptyMessage={loaded ? `Nessun ${singular} corrisponde ai filtri. Modifica la ricerca per vedere altre schede documentate.` : 'Caricamento delle schede…'}
      resultLabel={() => loaded
        ? `${items.length.toLocaleString('it-IT')} di ${total.toLocaleString('it-IT')} ${section}`
        : 'Caricamento…'}
      renderRow={place => <IndexResultRow
        href={alpinePlaceLink(place)}
        title={place.name}
        eyebrow={categoryLabel(place)}
        summary={place.operator || place.address || undefined}
        facts={facts(place)}
        media={<AlpinePlaceVisual place={place} compact />}
        mediaCaption={place.photo ? [place.photo.author, place.photo.license].filter(Boolean).join(' · ') : undefined}
        highlighted={selectedPlace?.slug === place.slug || hoveredSlug === place.slug}
        onHighlight={active => setHoveredSlug(active ? place.slug : null)}
      />}
    />
    {remaining > 0 && onLoadMore && <button className="cbv1-index__more" type="button"
      onClick={onLoadMore}>Mostra altri {Math.min(24, remaining).toLocaleString('it-IT')} risultati · {remaining.toLocaleString('it-IT')} rimanenti</button>}
    <p className="cbv1-explore__source">I punti rappresentano le posizioni documentate, non ingressi o accessi garantiti. Le fotografie sono attribuite alle fonti disponibili.</p>
  </AtlasShell>;
}
