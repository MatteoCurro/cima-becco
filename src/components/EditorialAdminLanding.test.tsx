// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,render,screen} from '@testing-library/react';
vi.mock('../lib/auth',()=>({useAuthUser:()=>({id:'local-admin-test'})}));
vi.mock('../lib/communityAccess',()=>({COMMUNITY_ACCOUNTS_READY:true}));
vi.mock('../lib/editorialCms',async load=>({...await load<typeof import('../lib/editorialCms')>(),isEditorialAdmin:async()=>true}));
vi.mock('./EditorialAdminOverview',()=>({EditorialAdminOverview:({view}:{view:string})=><p>Vista {view}</p>}));
afterEach(()=>{cleanup();vi.unstubAllEnvs();window.history.replaceState(null,'','/');});
it('opens the actual administration overview by default, not the legacy selector',async()=>{
 vi.stubEnv('VITE_EDITORIAL_ADMIN_ENABLED','true');
 window.history.replaceState(null,'','/amministrazione/');
 const {EditorialAdminPage}=await import('./EditorialAdminPage');
 render(<EditorialAdminPage/>);
 await screen.findByRole('heading',{name:'Panoramica'});
 await screen.findByText('Vista overview');
 expect(screen.getByRole('link',{name:'Panoramica'}).getAttribute('aria-current')).toBe('page');
 expect(screen.queryByLabelText('Tipo di scheda')).toBeNull();
 expect(document.querySelector('.cb-admin-console__topbar .wordmark--negative')).toBeTruthy();
});
