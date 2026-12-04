import { lazy, Suspense, type ReactNode } from 'react';

export type PublishedBoardScope = {
  kind: 'gym' | 'cai';
  atlasId: string;
  renderHero?: (id: string) => ReactNode;
};

const PublishedBoard = import.meta.env.VITE_ORG_BOARD_PUBLICATION_ENABLED === 'true'
  ? lazy(() => import('./OrganizationPublishedBoard').then(m => ({ default: m.OrganizationPublishedBoard })))
  : null;

export function OrganizationPublishedBoardSlot(scope: PublishedBoardScope) {
  return PublishedBoard ? <Suspense fallback={null}><PublishedBoard key={scope.kind + ':' + scope.atlasId} {...scope}/></Suspense> : null;
}
