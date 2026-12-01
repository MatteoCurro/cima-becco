import type { ReactNode } from 'react';
import { AtlasShell } from './AtlasShell';
import { DossierTemplate, type DossierSection, type DossierLink } from './DossierTemplate';
import { OrganizationFeed, type OrganizationFeedItem } from './OrganizationFeed';
import { V1Brand, V1Categories, V1FloatingNavigation } from './V1Navigation';

/**
 * Un solo dossier per sezioni CAI e palestre.
 * Lo stage contiene una vera immagine, una mappa con coordinate verificate,
 * oppure un fallback esplicito: mai pin dedotti da un semplice indirizzo.
 */
export type OrganizationTemplateProps = {
  kind: 'cai' | 'gym';
  title: string;
  summary?: ReactNode;
  logo?: ReactNode;
  metrics?: ReactNode;
  actions?: ReactNode;
  mediaStage?: ReactNode;
  board: readonly OrganizationFeedItem[];
  sections?: readonly DossierSection[];
  related?: readonly DossierLink[];
  sourceLinks?: ReactNode;
  indexHref?: string;
  indexLabel?: string;
};

export function OrganizationTemplate({
  kind, title, summary, logo, metrics, actions, mediaStage,
  board, sections = [], related = [], sourceLinks, indexHref, indexLabel,
}: OrganizationTemplateProps) {
  const sectionName = kind === 'cai' ? 'SEZIONE CAI' : 'PALESTRA DI ARRAMPICATA';
  return (
    <AtlasShell
      layout="balanced"
      brand={<V1Brand />}
      categories={<V1Categories active={kind === 'cai' ? 'sezioni-cai' : 'palestre'} />}
      floatingNavigation={<V1FloatingNavigation />}
      railHeading={indexHref ? <a className="cbv1-org__back" href={indexHref}>
        <span aria-hidden="true">←</span> {indexLabel ?? 'Torna all’indice'}
      </a> : undefined}
      stage={mediaStage ?? <div className="cbv1-org__stage-fallback">
        <span className="cbv1-org__stage-label">{sectionName} / CIMA BECCO</span>
        <strong>{title}</strong>
        <p>La posizione sulla mappa non è ancora verificata. Nessun punto inventato.</p>
      </div>}
      stageLabel={mediaStage ? 'Copertina o posizione verificata' : 'Posizione non verificata'}
      railLabel={kind === 'cai' ? 'Sezione CAI: bacheca e informazioni' : 'Palestra: bacheca e informazioni'}
    >
      <DossierTemplate
        eyebrow={sectionName}
        title={title}
        summary={summary}
        identityMedia={logo}
        metrics={metrics}
        actions={actions}
        sections={[
          {
            id: 'bacheca-organizzazione',
            eyebrow: 'DAL TERRITORIO',
            title: 'ULTIME NOVITÀ.',
            content: <OrganizationFeed items={board} />,
          },
          ...sections,
        ]}
        related={related}
      />
      {sourceLinks && <div className="cbv1-org__sources">{sourceLinks}</div>}
    </AtlasShell>
  );
}
