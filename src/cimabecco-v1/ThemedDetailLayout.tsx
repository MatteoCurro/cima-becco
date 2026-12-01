import type { ReactNode } from 'react';
import { DetailLayout } from '../components/DetailPrimitives';
import type { ExploreKind } from '../lib/exploreNavigation';
import { DossierPageShell } from './DossierPageShell';

/**
 * Adapter compatibile: riusa gli stessi children e lo stesso stage cartografico.
 * La V1 monta una sola shell; classic conserva DetailLayout senza variazioni.
 * L'hero di dominio resta dentro children fino alla migrazione a DossierTemplate.
 */
export function ThemedDetailLayout({
  category, children, sidebar, backHref, backLabel, sidebarLabel, className = '',
}: {
  category: ExploreKind;
  children: ReactNode;
  sidebar: ReactNode;
  backHref: string;
  backLabel: string;
  sidebarLabel: string;
  className?: string;
}) {
  const v1Design = typeof document !== 'undefined' &&
    document.documentElement.classList.contains('cb-cimabecco-v1');
  return v1Design ?
    <DossierPageShell category={category}
      stage={sidebar} stageLabel={sidebarLabel} railLabel="Informazioni e dossier"
      backHref={backHref} backLabel={backLabel}>
      <div className={className}>{children}</div>
    </DossierPageShell> :
    <DetailLayout backHref={backHref} backLabel={backLabel}
      sidebarLabel={sidebarLabel} sidebar={sidebar} className={className}>
      {children}
    </DetailLayout>;
}
