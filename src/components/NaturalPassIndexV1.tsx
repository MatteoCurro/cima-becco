import { useMemo, useState, type ReactNode } from 'react';
import { AtlasShell, IndexTemplate, IndexResultRow, V1Brand, V1Categories, V1FloatingNavigation } from '../cimabecco-v1';
import { AlpineAtlasMap, type NaturalMapPoint } from './AlpineAtlasMap';
import { naturalPassUrl, naturalPassLabel, type NaturalPass } from '../lib/naturalPassRelease';
import type { AlpinePlace } from '../lib/alpinePlaces';

const NO_PLACES:AlpinePlace[]=[];

export type NaturalPassIndexV1Props={
  items: readonly NaturalPass[];
  allPoints: NaturalMapPoint[];
  total:number;
  loaded:boolean;
  filters:ReactNode;
  onLoadMore?:()=>void;
  remaining:number;
};

/** All places have passed the same strict G2 identity, geo, photo and source gates. */
export function NaturalPassIndexV1({items,allPoints,total,loaded,filters,onLoadMore,remaining}:NaturalPassIndexV1Props){
  const [hovered,setHovered]=useState<string|null>(null);
  const known=useMemo(()=>new Set(allPoints.map(point=>point.slug)),[allPoints]);
  return <AtlasShell
    layout="index"
    brand={<V1Brand />}
    categories={<V1Categories active="passi" />}
    floatingNavigation={<V1FloatingNavigation />}
    railLabel="Indice dei passi e valichi verificati"
    stageLabel="Carta topografica dei valichi documentati"
    railFooter={<p className="cbv1-rail__source">Identità e posizione da fonti riconciliate · <a href="/fonti-e-crediti/">Fonti e crediti</a></p>}
    stage={<div className="cbv1-explore__map">
      <AlpineAtlasMap places={NO_PLACES} kind="borgo" naturalPoints={allPoints}
        highlightedNaturalSlug={hovered}
        naturalPreviewHref={point=>known.has(point.slug)?naturalPassUrl(point.slug):null}
        presentation="index" initialBasemap="topo" pitch={0}
        height="100%" caption="Passi e valichi con coordinate verificate" />
    </div>}
  >
    <IndexTemplate
      filters={filters}
      title="PASSI E VALICHI."
      description="I passi alpini verificati, con quote documentate e denominazioni locali. La carta non certifica l'apertura dei collegamenti o la percorribilità dei sentieri."
      headingSlot={<span className="cbv1-index__eyebrow">ATLANTE / GEOGRAFIA / VALICHI</span>}
      items={items}
      getKey={feature=>feature.id}
      emptyMessage={loaded?'Nessun valico corrisponde alla ricerca.':'Caricamento dei passi documentati…'}
      resultLabel={()=>`${items.length.toLocaleString('it-IT')} di ${total.toLocaleString('it-IT')} valichi verificati G2`}
      renderRow={feature=>{
        const photo=feature.media.find(media=>media.kind==='photo'&&
          media.subjectVerified===true&&media.reuseAllowed===true);
        const elevation=feature.facts.elevationM;
        return <IndexResultRow
          href={naturalPassUrl(feature.slug)}
          title={feature.name}
          eyebrow={naturalPassLabel(feature).toLocaleUpperCase('it-IT')+' · G2'}
          summary={feature.shortSummary||feature.description.slice(0,170)}
          facts={Number(elevation.value).toLocaleString('it-IT')+' m · '+
            (elevation.method==='estimated'?'stima altimetrica dichiarata':'quota riportata dalla fonte')}
          media={photo&&photo.url?<img src={photo.url} alt={'Fotografia verificata: '+feature.name}
            loading="lazy" decoding="async"/>:undefined}
          highlighted={hovered===feature.slug}
          onHighlight={active=>setHovered(active?feature.slug:null)}
        />;
      }}
    />
    {onLoadMore&&remaining>0&&<button className="cbv1-index__more" onClick={onLoadMore} type="button">
      Carica altri valichi ({remaining.toLocaleString('it-IT')} rimanenti)
    </button>}
    <p className="cbv1-explore__source">La mappa mostra tutti i valichi G2 verificati; ricerca e ordinamento agiscono sull'elenco senza ricreare la camera.</p>
  </AtlasShell>;
}
