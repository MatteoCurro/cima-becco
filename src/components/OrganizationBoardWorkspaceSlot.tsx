import { lazy, Suspense } from 'react';
import type { OrganizationBoardWorkspaceProps } from './OrganizationPrivateBoard';

const Editor=import.meta.env.VITE_ORG_PRIVATE_BOARD_ENABLED==='true'
  ? lazy(()=>import('./OrganizationPrivateBoard').then(m=>({default:m.OrganizationPrivateBoard})))
  : null;

export function OrganizationBoardWorkspaceSlot(scope:Omit<OrganizationBoardWorkspaceProps,'enabled'>) {
  return Editor?<Suspense fallback={null}><Editor enabled {...scope}/></Suspense>:null;
}
