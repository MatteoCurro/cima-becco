import type { ReactNode } from 'react';
import { AtlasShell, IndexResultRow, IndexTemplate, V1Brand, V1Categories, V1FloatingNavigation } from '../cimabecco-v1';

/** Rappresentazione del censimento CAI già pubblicato: nessuna nuova anagrafica. */
export type CaiIndexItemV1 = {
  id: string;
  name: string;
  region?: string | null;
  isSubsection: boolean;
  gate: 'G0' | 'G1' | 'G2';
  href: string;
  external: boolean;
  emblem?: { url: string; caption: string };
};
export type CaiIndexV1Props = {
  items: readonly CaiIndexItemV1[];
  totalFiltered: number;
  totalVerified: number;
  loaded: boolean;
  filters: ReactNode;
  onLoadMore?: () => void;
  remaining: number;
};

/** La mappa non può attribuire coordinate mai verificate a una sezione. */
export function CaiIndexV1({
  items, totalFiltered, totalVerified, loaded, filters, onLoadMore, remaining,
}: CaiIndexV1Props) {
  return <AtlasShell
    layout="index"
    brand={<V1Brand />}
    categories={<V1Categories active="sezioni-cai" />}
    floatingNavigation={<V1FloatingNavigation />}
    railLabel="Indice delle sezioni e sottosezioni CAI"
    stageLabel="Repertorio nazionale CAI, senza geolocalizzazioni inventate"
    railFooter={<p className="cbv1-rail__source">Fonte istituzionale CAI · <a href="/fonti-e-crediti/">Fonti e crediti</a></p>}
    stage={<div className="cbv1-cai__stage">
      <span className="cbv1-cai__stage-eyebrow">01 / CLUB ALPINO ITALIANO</span>
      <strong>LA MONTAGNA SI FA INSIEME.</strong>
      <p>{totalFiltered.toLocaleString('it-IT')} identità in repertorio · {totalVerified.toLocaleString('it-IT')} dossier verificati G1/G2.</p>
      <small>Le sedi non sono punti geografici: una mappa comparirà solo quando saranno disponibili coordinate verificabili.</small>
    </div>}
  >
    <IndexTemplate
      filters={filters}
      title="SEZIONI CAI."
      description="Repertorio nazionale delle sezioni e sottosezioni. Il censimento G0 rimanda alla fonte ufficiale; soltanto G1/G2 dispone di un dossier Cima Becco."
      headingSlot={<span className="cbv1-index__eyebrow">ATLANTE / COMUNITÀ / CAI</span>}
      items={items}
      getKey={item => item.id}
      emptyMessage={loaded ? 'Nessuna sezione corrisponde alla ricerca.' : 'Caricamento del repertorio CAI…'}
      resultLabel={() => loaded
        ? `${items.length.toLocaleString('it-IT')} di ${totalFiltered.toLocaleString('it-IT')} sezioni`
        : 'Caricamento repertorio…'}
      renderRow={item => <IndexResultRow
        href={item.href}
        target={item.external ? '_blank' : undefined}
        title={item.name}
        eyebrow={item.isSubsection ? `SOTTOSEZIONE CAI · ${item.gate}` : `SEZIONE CAI · ${item.gate}`}
        summary={item.external
          ? 'Solo censimento G0 — consulta la directory ufficiale CAI; nessun dossier geografico inventato.'
          : 'Scheda verificata: apri il dossier istituzionale.'}
        facts={item.region || undefined}
        media={item.emblem ? <img src={item.emblem.url} alt={'Stemma verificato: ' + item.name}
          loading="lazy" decoding="async" /> : undefined}
        mediaCaption={item.emblem?.caption}
      />}
    />
    {onLoadMore && remaining > 0 && <button className="cbv1-index__more" type="button"
      onClick={onLoadMore}>Mostra altre sezioni ({remaining.toLocaleString('it-IT')} rimanenti)</button>}
  </AtlasShell>;
}
