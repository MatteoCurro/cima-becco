import { AtlasIcon, type AtlasIconName } from './AtlasIcon';
import type { ReactNode } from 'react';
// Shared location dossier spacing is owned here, never duplicated in page CSS.
import '../locationProfile.css';

export type DetailMetric = { label: string; value: ReactNode; title?: string; icon?:AtlasIconName };
export type DetailFact = { label: string; value: ReactNode; icon?:AtlasIconName };

/** Gli stessi elementi informativi per rifugi, bivacchi, paesi, trekking e percorsi. */
export function DetailMetrics({ items, label }: { items: readonly DetailMetric[]; label?: string }) {
  if (!items.length) return null;
  return <div className={`cbv1-metrics cb-detail-metrics${items.length===1?' cb-detail-metrics--single':''}`} aria-label={label}>
    {items.map(item => <div className="cbv1-metric cb-detail-metric" key={item.label} title={item.title}>
      <span>{item.label}</span><strong>{item.value}</strong>
    </div>)}
  </div>;
}

export function DetailFacts({ rows }: { rows: readonly DetailFact[] }) {
  if (!rows.length) return null;
  return <dl className="cbv1-facts cb-detail-facts">{rows.map(row =>
    <div key={row.label}><dt>{row.icon&&<AtlasIcon name={row.icon} size={14}/>} {row.label}</dt><dd>{row.value}</dd></div>
  )}</dl>;
}

export function DetailSectionHeading({ title, description, id }: { kicker?: string; title: string; description?: string; id?: string }) {
  return <div className="cbv1-section-heading cb-detail-section-heading">
    <h2 id={id}>{title}</h2>{description && <p>{description}</p>}
  </div>;
}

/** Un unico contenitore editoriale/mappa, con sezioni e dati variabili per tipologia. */
export function DetailLayout({
  children, sidebar, backHref, backLabel, sidebarLabel, className = '',
}: {
  children: ReactNode;
  sidebar: ReactNode;
  backHref: string;
  backLabel: string;
  sidebarLabel: string;
  className?: string;
}) {
  return <article className={`cb-location-profile cb-document-page${className ? ' ' + className : ''}`}>
    <div className="cb-location-body">
      <div className="cb-location-content">
        <a className="cb-location-back" href={backHref}><AtlasIcon name="arrow-left" size={14}/> {backLabel}</a>
        {children}
      </div>
      <aside className="cb-location-sidebar" aria-label={sidebarLabel}>{sidebar}</aside>
    </div>
  </article>;
}
