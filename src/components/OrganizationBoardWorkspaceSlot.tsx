import { lazy, Suspense } from 'react';
import type { BoardScope } from '../lib/privateOrganizationBoard';

const Editor=import.meta.env.VITE_ORG_PRIVATE_BOARD_ENABLED==='true'
  ? lazy(()=>import('./OrganizationPrivateBoard').then(m=>({default:m.OrganizationPrivateBoard})))
  : null;

export function OrganizationBoardWorkspaceSlot(scope:BoardScope) {
  return Editor?<Suspense fallback={null}><Editor enabled {...scope}/></Suspense>:null;
}
