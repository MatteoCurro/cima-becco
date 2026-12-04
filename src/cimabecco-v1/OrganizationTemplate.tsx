import type { ReactNode } from 'react';
import { DossierPageShell } from './DossierPageShell';
import { DossierTemplate, type DossierSection, type DossierLink } from './DossierTemplate';
import { OrganizationFeed, type OrganizationFeedItem } from './OrganizationFeed';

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
  hideEmptyBoard?: boolean;
  publishedBoard?: ReactNode;
  sections?: readonly DossierSection[];
  related?: readonly DossierLink[];
  sourceLinks?: ReactNode;
  indexHref?: string;
  indexLabel?: string;
};

export function OrganizationTemplate({
  kind, title, summary, logo, metrics, actions, mediaStage,
  board, hideEmptyBoard = false, publishedBoard, sections = [], related = [], sourceLinks, indexHref, indexLabel,
}: OrganizationTemplateProps) {
  const sectionName = kind === 'cai' ? 'SEZIONE CAI' : 'PALESTRA DI ARRAMPICATA';
  return (
    <DossierPageShell
      category={kind === 'cai' ? 'sezioni-cai' : 'palestre'}
      backHref={indexHref}
      backLabel={indexLabel ?? 'Torna all’indice'}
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
          ...(!hideEmptyBoard || board.length ? [{
            id: 'bacheca-organizzazione',
            eyebrow: 'DAL TERRITORIO',
            title: 'ULTIME NOVITÀ.',
            content: <OrganizationFeed items={board} />,
          }] : []),
          ...sections,
        ]}
        related={related}
      />
      {publishedBoard}
      {sourceLinks && <div className="cbv1-org__sources">{sourceLinks}</div>}
    </DossierPageShell>
  );
}
