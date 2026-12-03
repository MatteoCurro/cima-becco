import type { ReactNode } from 'react';
import { ExternalLinkIcon } from '../components/icons';
import './theme/theme.scss';

/** Le sezioni sono renderate dagli adapter di dominio; il tema non legge API. */
export type DossierSection = {
  id: string;
  eyebrow?: string;
  title: string;
  content: ReactNode;
};
export type DossierLink = { id: string; label: string; href: string; description?: string };

export type DossierTemplateProps = {
  eyebrow?: string;
  title: string;
  summary?: ReactNode;
  identityMedia?: ReactNode;
  metrics?: ReactNode;
  actions?: ReactNode;
  sections: readonly DossierSection[];
  related?: readonly DossierLink[];
};

/** One editorial hero for every kind, with optional verified media and domain slots. */
export function DossierHero({ eyebrow, title, summary, identityMedia, metrics, actions, children, media }: {
  eyebrow?: ReactNode; title: ReactNode; summary?: ReactNode; identityMedia?: ReactNode;
  metrics?: ReactNode; actions?: ReactNode; children?: ReactNode; media?: ReactNode;
}) {
  return <header className="cbv1-dossier__header cb-column">
    {eyebrow && <div className="cbv1-dossier__eyebrow">{eyebrow}</div>}
    <div className="cbv1-dossier__identity cb-row cb-align-start cb-justify-between">
      <div className="cbv1-dossier__intro">
        <h1 className="cbv1-dossier__title">{title}</h1>
        {summary && <div className="cbv1-dossier__summary">{summary}</div>}
      </div>
      {identityMedia && <div className="cbv1-dossier__identity-media">{identityMedia}</div>}
    </div>
    {children && <div className="cbv1-dossier__intro-content">{children}</div>}
    {metrics && <div className="cbv1-dossier__metrics">{metrics}</div>}
    {actions && <div className="cbv1-dossier__actions">{actions}</div>}
    {media && <div className="cbv1-dossier__media">{media}</div>}
  </header>;
}

export function DossierTemplate({
  eyebrow, title, summary, identityMedia, metrics,
  actions, sections, related = [],
}: DossierTemplateProps) {
  return (
    <article className="cbv1-dossier cb-column">
      <DossierHero eyebrow={eyebrow} title={title} summary={summary}
        identityMedia={identityMedia} metrics={metrics} actions={actions}/>
      {sections.map((section) => (
        <section key={section.id} id={section.id} className="cbv1-dossier__section">
          {section.eyebrow && <span className="cbv1-dossier__eyebrow">{section.eyebrow}</span>}
          <h2>{section.title}</h2>
          <div className="cbv1-dossier__section-body">{section.content}</div>
        </section>
      ))}
      {related.length > 0 && (
        <nav className="cbv1-dossier__related" aria-label="Luoghi e pagine collegate">
          <span className="cbv1-dossier__eyebrow">COLLEGAMENTI VERIFICATI</span>
          {related.map((link) => (
            <a key={link.id} href={link.href}>
              <span><strong>{link.label}</strong>{link.description && <small>{link.description}</small>}</span>
              <ExternalLinkIcon size={18}/>
            </a>
          ))}
        </nav>
      )}
    </article>
  );
}
