import type { ReactNode } from 'react';
import './cimabecco-v1.css';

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
  className = '',
}: AtlasShellProps) {
  return (
    <div className={['cbv1-shell', `cbv1-shell--${layout}`, className].filter(Boolean).join(' ')}>
      <section className="cbv1-rail" aria-label={railLabel}>
        <div className="cbv1-rail__brand">{brand}</div>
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
        <div className="cbv1-stage__mobile-brand">{brand}</div>
        <div className="cbv1-stage__media">{stage}</div>
        <div className="cbv1-stage__navigation">{floatingNavigation}</div>
        {stageControls && <div className="cbv1-stage__controls">{stageControls}</div>}
      </section>
    </div>
  );
}
