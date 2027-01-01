import type { ReactNode } from 'react';
import type { ExploreKind } from '../lib/exploreNavigation';
import { DossierPageShell } from './DossierPageShell';

/** Geographic dossier adapter. The canonical shell is unconditional; domain sections are migrated separately. */
export function ThemedDetailLayout({
  category, children, sidebar, backHref, backLabel, sidebarLabel, editorialCoverUrl, className = '',
}: {
  category: ExploreKind;
  children: ReactNode;
  sidebar: ReactNode;
  backHref: string;
  backLabel: string;
  sidebarLabel: string;
  className?: string;
  editorialCoverUrl?: string;
}) {
  return <DossierPageShell category={category}
      stage={sidebar} stageLabel={sidebarLabel} railLabel="Informazioni e dossier"
      backHref={backHref} backLabel={backLabel} editorialCoverUrl={editorialCoverUrl}>
      <div className={className}>{children}</div>
    </DossierPageShell>;
}
