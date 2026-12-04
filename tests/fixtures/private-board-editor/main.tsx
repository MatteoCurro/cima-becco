import { createRoot } from 'react-dom/client';
import { OrganizationPrivateBoard } from '../../../src/components/OrganizationPrivateBoard';
const params=new URLSearchParams(location.search);
createRoot(document.getElementById('root')!).render(<OrganizationPrivateBoard enabled={params.has('enabled')} kind="gym" atlasId="it-gym-900001"/>);
