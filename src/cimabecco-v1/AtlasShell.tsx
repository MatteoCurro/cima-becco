import { useId, useState, type ReactNode } from 'react';
import './cimabecco-v1.css';
import { ExternalLinkIcon } from '../components/icons';

/** Solo struttura visiva. URL, menu, mappe, ricerca e dati restano nei controller. */
export type AtlasShellLayout = 'index' | 'balanced';
export type AtlasShellProps = {
  layout: AtlasShellLayout;
  brand: ReactNode;
  categories: ReactNode;
  children: ReactNode;
  stage: ReactNode;
  floatingNavigation: ReactNode;
  filters?: ReactNode;
  railHeading?: ReactNode;
  railFooter?: ReactNode;
  stageControls?: ReactNode;
  stageLabel?: string;
  railLabel?: string;
  className?: string;
  /** False when the map already owns expansion or the stage is a scrollable topo. */
  expandStage?: boolean;
};

/**
 * Shell unica di CimaBecco V1:
 * - 39/61 per gli indici
 * - 50/50 per i dossier organizzativi e i profili
 * - stage a tutta altezza, nav flottante
 * - mobile: stage sopra i contenuti, un unico scroll
 *
 * I cambi di filtri/hover non smontano il motore cartografico.
 */
export function AtlasShell({
  layout, brand, categories, children, stage, floatingNavigation,
  filters, railHeading, railFooter, stageControls,
  stageLabel = 'Mappa o copertina', railLabel = 'Informazioni e filtri',
  className = '', expandStage = true,
}: AtlasShellProps) {
  const [stageExpanded, setStageExpanded] = useState(false);
  const stageId = useId();
  return (
    <div className={['cbv1-shell', `cbv1-shell--${layout}`, expandStage && stageExpanded ? 'cbv1-shell--stage-expanded' : '', className].filter(Boolean).join(' ')}>
      <section className="cbv1-rail cb-column" aria-label={railLabel}>
        <div className="cbv1-rail__brand cb-row cb-align-center cb-justify-between cb-gap-3">{brand}</div>
        <div className="cbv1-rail__categories">{categories}</div>
        {/* Filters occupy real space ABOVE the list scroller. A sticky filter
            inside this scroller overlapped the first row when Playwright or
            keyboard users scrolled it into view (verified in both browsers).
            Shared fix: one scrollable results pane, zero overlay interception. */}
        {filters && <div className="cbv1-rail__filters">{filters}</div>}
        <div className="cbv1-rail__scroll">
          {railHeading && <div className="cbv1-rail__heading">{railHeading}</div>}
          <div className="cbv1-rail__body">{children}</div>
        </div>
        {railFooter && <div className="cbv1-rail__footer">{railFooter}</div>}
      </section>
      <section className="cbv1-stage" aria-label={stageLabel}>
        <div id={stageId} className="cbv1-stage__media">{stage}</div>
        {expandStage && <button type="button" className="cbv1-stage__expand" aria-controls={stageId}
          aria-expanded={stageExpanded} aria-label={stageExpanded ? 'Riduci vista' : 'Espandi vista'} title={stageExpanded ? 'Riduci vista' : 'Espandi vista'} onClick={() => setStageExpanded(value => !value)}>
          <span className="cbv1-stage__expand-label">{stageExpanded ? 'Riduci vista' : 'Espandi vista'}</span><span aria-hidden="true" style={stageExpanded?{transform:'rotate(180deg)'}:undefined}><ExternalLinkIcon size={20}/></span>
        </button>}
        <div className="cbv1-stage__navigation">{floatingNavigation}</div>
        {stageControls && <div className="cbv1-stage__controls">{stageControls}</div>}
      </section>
    </div>
  );
}
