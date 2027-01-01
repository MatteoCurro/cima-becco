import { AtlasIcon } from './AtlasIcon';
import { useEffect, useState, type ReactNode } from 'react';
import { AtlasShell, IndexResultRow, IndexTemplate, V1Brand, V1FloatingNavigation } from '../cimabecco-v1';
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
  ].join(' · ');
}

export function AlpineExploreIndexV1({
  section, kind, title, description, singular, items, mapPlaces, total, loaded, filters,
  selectedPlace, onSelect, onClearSelected, onLoadMore, remaining,
}: AlpineExploreIndexV1Props) {
  const [hoveredSlug, setHoveredSlug] = useState<string | null>(null);
  const [covers,setCovers]=useState<Record<string,NonNullable<AlpinePlace['photo']>>>({});
  const base=import.meta.env.BASE_URL;
  useEffect(()=>{
    let active=true;
    void fetch(base+'data/atlas/editorial-location-covers-v1.json').then(r=>r.ok?r.json():null).then(doc=>{
      if(active&&doc?.version===1&&doc.covers&&typeof doc.covers==='object')setCovers(doc.covers);
    }).catch(()=>{});
    return()=>{active=false;};
  },[base]);
  function visual(place:AlpinePlace){
    if(place.photo)return place;
    const href=alpinePlaceLink(place);
    const cover=covers['/'+href.slice(base.length)];
    return cover&&/^\/media\/atlas-editorial\/[a-f0-9]{64}\.(jpg|png|webp)$/.test(cover.url)?
      {...place,photo:{...cover,url:base+cover.url.slice(1)}}:place;
  }
  return <AtlasShell
    layout="index"
    brand={<V1Brand />}
    floatingNavigation={<V1FloatingNavigation />}
    railLabel={'Indice e filtri: ' + section}
    stageLabel={'Mappa topografica: ' + section}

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
        media={visual(place).photo?<AlpinePlaceVisual place={visual(place)} compact />:undefined}
        highlighted={selectedPlace?.slug === place.slug || hoveredSlug === place.slug}
        onHighlight={active => setHoveredSlug(active ? place.slug : null)}
      />}
    />
    {remaining > 0 && onLoadMore && <button className="cbv1-index__more" type="button"
      onClick={onLoadMore}>Mostra altri {Math.min(24, remaining).toLocaleString('it-IT')} risultati · {remaining.toLocaleString('it-IT')} rimanenti</button>}
  </AtlasShell>;
}
