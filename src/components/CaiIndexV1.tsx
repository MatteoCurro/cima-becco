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
  completeBasic: boolean;
  emblem?: { url: string; caption: string };
};
export type CaiIndexV1Props = {
  items: readonly CaiIndexItemV1[];
  totalFiltered: number;
  profileSummary: string;
  loaded: boolean;
  filters: ReactNode;
  onLoadMore?: () => void;
  remaining: number;
};

/** La mappa non può attribuire coordinate mai verificate a una sezione. */
export function CaiIndexV1({
  items, totalFiltered, profileSummary, loaded, filters, onLoadMore, remaining,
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
      <p>{profileSummary}</p>
    </div>}
  >
    <IndexTemplate
      filters={filters}
      title="SEZIONI CAI."
      description="Repertorio nazionale del Club Alpino Italiano. Le schede anagrafiche riportano i dati della directory CAI; quelle verificate includono riscontri da altre fonti."
      headingSlot={<span className="cbv1-index__eyebrow">ATLANTE / COMUNITÀ / CAI</span>}
      items={items}
      getKey={item => item.id}
      emptyMessage={loaded ? 'Nessuna sezione corrisponde alla ricerca.' : 'Caricamento del repertorio CAI…'}
      resultLabel={() => loaded
        ? `${items.length.toLocaleString('it-IT')} di ${totalFiltered.toLocaleString('it-IT')} ${totalFiltered === 1 ? 'sezione' : 'sezioni'}`
        : 'Caricamento repertorio…'}
      renderRow={item => <IndexResultRow
        href={item.href}
        target={item.external ? '_blank' : undefined}
        title={item.name}
        eyebrow={item.isSubsection ? 'SOTTOSEZIONE CAI' : 'SEZIONE CAI'}
        summary={item.external
          ? 'Consulta la directory ufficiale CAI.'
          : item.completeBasic ? 'Recapiti di base completi'
            : item.gate === 'G0' ? 'Scheda anagrafica CAI' : 'Scheda verificata'}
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
