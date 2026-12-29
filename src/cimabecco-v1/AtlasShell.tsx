import { useId, useRef, useState, type ReactNode } from 'react';
import './theme/theme.scss';
import { SiteFooter } from '../components/SiteChrome';
import { ExternalLinkIcon } from '../components/icons';

/** Solo struttura visiva. URL, menu, mappe, ricerca e dati restano nei controller. */
export type AtlasShellLayout = 'index' | 'balanced';
export type AtlasShellProps = {
  layout: AtlasShellLayout;
  brand: ReactNode;
  categories?: ReactNode;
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
 * - 42/58 per indici e dossier
 * - stage a tutta altezza, header comune
 * - mobile: un unico scroll, accesso diretto alle due viste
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
  const railRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLElement>(null);
  const selectedRowRef = useRef<HTMLElement | null>(null);
  return (
    <div className={['cbv1-shell', `cbv1-shell--${layout}`, expandStage && stageExpanded ? 'cbv1-shell--stage-expanded' : '', className].filter(Boolean).join(' ')}>
      <section ref={railRef} className="cbv1-rail cb-column" aria-label={railLabel} onClickCapture={event=>{
        if(event.target instanceof Element && event.target.closest('.cbv1-row--button'))
          selectedRowRef.current=event.target.closest<HTMLElement>('.cbv1-row');
      }}>
        <div className="cbv1-rail__brand cb-row cb-align-center cb-justify-between cb-gap-3">{brand}</div>
        {categories && <div className="cbv1-rail__categories">{categories}</div>}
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
      <section ref={stageRef} className="cbv1-stage" aria-label={stageLabel}>
        <div id={stageId} className="cbv1-stage__media">{stage}</div>
        {expandStage && <button type="button" className="cbv1-stage__expand" aria-controls={stageId}
          aria-expanded={stageExpanded} aria-label={stageExpanded ? 'Riduci vista' : 'Espandi vista'} title={stageExpanded ? 'Riduci vista' : 'Espandi vista'} onClick={() => setStageExpanded(value => !value)}>
          <span className="cbv1-stage__expand-label">{stageExpanded ? 'Riduci vista' : 'Espandi vista'}</span><span className="cbv1-stage__expand-icon" aria-hidden="true"><ExternalLinkIcon size={20}/></span>
        </button>}
        <div className="cbv1-stage__navigation">{floatingNavigation}</div>
        {stageControls && <div className="cbv1-stage__controls">{stageControls}</div>}
      </section>
      <SiteFooter compact/>
      <nav className="cbv1-mobile-views" aria-label="Vista della pagina">
        <button type="button" onClick={()=>{
          const row=selectedRowRef.current;
          (layout==='index'&&row?.isConnected?row:railRef.current)?.scrollIntoView({block:'start'});
        }}>{layout==='index'?'Lista':'Scheda'}</button>
        <button type="button" onClick={()=>stageRef.current?.scrollIntoView({block:'start'})}>{/mappa|topografic|cartografic|territorio|posizione|traccia/i.test(stageLabel)?'Mappa':/foto|topo|ritratto|copertina/i.test(stageLabel)?'Foto':'Vista'}</button>
      </nav>
    </div>
  );
}
