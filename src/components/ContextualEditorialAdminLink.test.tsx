import gymData from '../../public/data/atlas/climbing-gyms-v1.json?raw';
import caiData from '../../public/data/atlas/cai-organizations-v1.json?raw';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const h=vi.hoisted(()=>({
 user:vi.fn(),gate:vi.fn(),lookup:vi.fn(),list:vi.fn(),getEntry:vi.fn(),listRevisions:vi.fn(),rpc:vi.fn(),
}));
vi.mock('../lib/auth',()=>({useAuthUser:h.user}));
vi.mock('../lib/communityAccess',()=>({COMMUNITY_ACCOUNTS_READY:true}));
vi.mock('../lib/api',()=>({SUPABASE_CONFIGURED:true,COMMUNITY_ARCHIVE_ENABLED:false,supabase:{rpc:h.rpc}}));
vi.mock('./GenericCommunityPhotoSection',()=>({GenericCommunityPhotoSection:()=>null}));
vi.mock('./AuthModal',()=>({AuthModal:()=>null}));
vi.mock('./SiteChrome',async original=>({...await original<typeof import('./SiteChrome')>(),SiteHeader:()=>null,SiteFooter:()=>null}));
vi.mock('./AlpineAtlasMap',()=>({AlpineAtlasMap:()=>null}));
vi.mock('./OrganizationClaimRequest',()=>({OrganizationClaimRequest:()=>null}));
vi.mock('./OrganizationGalleryPanel',()=>({OrganizationGalleryPanel:()=>null}));
vi.mock('./DescriptionPublicationControls',()=>({DescriptionPublicationControls:()=>null}));
vi.mock('./OrganizationDescriptionReview',()=>({OrganizationDescriptionReview:()=>null}));
vi.mock('./OrganizationClaimReview',()=>({OrganizationClaimReview:()=>null}));
vi.mock('../lib/editorialCms',async useOriginal=>({
 ...await useOriginal<typeof import('../lib/editorialCms')>(),
 isEditorialAdmin:h.gate,getEditorialTarget:h.lookup,pageTargets:h.list,getEntry:h.getEntry,listRevisions:h.listRevisions,
}));

const king={kind:'gym',atlas_id:'it-gym-0001',slug:'king-rock-verona',display_name:'King Rock',active:true};
const cuneo={kind:'cai',atlas_id:'org:cai:sezione:9212006',slug:'cai-cuneo',display_name:'CAI CUNEO',active:true};
const gymCatalog=JSON.parse(gymData);
const caiCatalog=JSON.parse(caiData);
const gym=gymCatalog.gyms.find((x:{id:string})=>x.id===king.atlas_id);
const cai=caiCatalog.entities.find((x:{organizationId:string})=>x.organizationId===cuneo.atlas_id);
const browse=(href:string)=>window.history.replaceState(null,'',href);
beforeEach(()=>{
 vi.stubEnv('VITE_EDITORIAL_ADMIN_ENABLED','true');
 h.user.mockReturnValue({id:'local-admin-test'});
 h.gate.mockResolvedValue(true);
 h.getEntry.mockResolvedValue(null);
 h.listRevisions.mockResolvedValue([]);
 h.list.mockImplementation(async(kind:string)=>kind==='gym'?[king]:[cuneo]);
 h.lookup.mockImplementation(async(kind:string,id:string)=>[king,cuneo].find(x=>x.kind===kind&&x.atlas_id===id)??null);
 h.rpc.mockReturnValue({abortSignal:async()=>({data:[],error:null})});
 vi.stubGlobal('fetch',vi.fn(async(url:string)=>{
   if(String(url).includes('climbing-gyms'))return {ok:true,json:async()=>({gyms:[gym]})};
   return {ok:true,json:async()=>({...caiCatalog,entities:[cai]})};
 }));
});
afterEach(()=>{cleanup();vi.unstubAllEnvs();vi.unstubAllGlobals();vi.clearAllMocks();browse('/');});

it('links the real King Rock dossier route to its canonical editor and back to the public route',async()=>{
 browse('/palestre/king-rock-verona/');
 const {GymsPage}=await import('./GymsPage');
 const {EditorialAdminPage}=await import('./EditorialAdminPage');
 const page=render(<GymsPage/>);
 const link=await screen.findByRole('link',{name:'Modifica in amministrazione'});
 expect(link.getAttribute('href')).toBe('/amministrazione/?tipo=gym&scheda=it-gym-0001');
 expect(h.gate).toHaveBeenCalledTimes(1);expect(h.lookup).not.toHaveBeenCalled();
 page.unmount();browse(link.getAttribute('href')!);render(<EditorialAdminPage/>);
 expect(await screen.findByRole('heading',{name:'King Rock'})).toBeTruthy();
 expect(h.lookup).toHaveBeenCalledExactlyOnceWith('gym','it-gym-0001',expect.any(AbortSignal));
 expect(h.list).not.toHaveBeenCalled();
 expect(screen.getByRole('link',{name:'Visualizza scheda'}).getAttribute('href')).toBe('/palestre/king-rock-verona/');
});

it('uses the CAI canonical target, preserves search in Back/Forward, and links to the verified dossier',async()=>{
 browse('/sezioni-cai/cai-cuneo/');
 const {CaiOrganizationsPage}=await import('./CaiOrganizationsPage');
 const {EditorialAdminPage}=await import('./EditorialAdminPage');
 const page=render(<CaiOrganizationsPage/>);
 const link=await screen.findByRole('link',{name:'Modifica in amministrazione'});
 expect(link.getAttribute('href')).toBe('/amministrazione/?tipo=cai&scheda=org%3Acai%3Asezione%3A9212006');
 page.unmount();browse(link.getAttribute('href')!);render(<EditorialAdminPage/>);
 expect((await screen.findByRole('link',{name:'Visualizza scheda'})).getAttribute('href')).toBe('/sezioni-cai/cai-cuneo/');
 expect(h.lookup).toHaveBeenCalledExactlyOnceWith('cai','org:cai:sezione:9212006',expect.any(AbortSignal));
 fireEvent.click(screen.getByRole('button',{name:'Torna all’elenco'}));
 const search=await screen.findByLabelText('Cerca per nome');
 fireEvent.change(search,{target:{value:'Cuneo'}});
 fireEvent.click(screen.getByRole('button',{name:'Cerca'}));
 fireEvent.click(await screen.findByRole('button',{name:'CAI CUNEO'}));
 expect(window.location.search).toContain('scheda=org%3Acai%3Asezione%3A9212006');
 window.history.back();
 await waitFor(()=>expect((screen.getByLabelText('Cerca per nome') as HTMLInputElement).value).toBe('Cuneo'));
 window.history.forward();
 expect(await screen.findByRole('link',{name:'Visualizza scheda'})).toBeTruthy();
});

it('checks no admin permission on anonymous or index visits, and reads no editorial target or editor data after a denial',async()=>{
 const {GymsPage}=await import('./GymsPage');
 const {EditorialAdminPage}=await import('./EditorialAdminPage');
 browse('/palestre/');
 let view=render(<GymsPage/>);
 await screen.findByRole('link',{name:/King Rock/});
 expect(h.gate).not.toHaveBeenCalled();
 view.unmount();
 h.user.mockReturnValue(null);browse('/palestre/king-rock-verona/');
 view=render(<GymsPage/>);
 await screen.findByRole('heading',{name:'King Rock'});
 expect(h.gate).not.toHaveBeenCalled();expect(screen.queryByText('Modifica in amministrazione')).toBeNull();
 view.unmount();
 h.user.mockReturnValue({id:'local-ordinary-test'});h.gate.mockResolvedValue(false);
 browse('/amministrazione/?tipo=gym&scheda=it-gym-0001');
 render(<EditorialAdminPage/>);
 await screen.findByText('Accesso riservato agli amministratori.');
 expect(h.lookup).not.toHaveBeenCalled();expect(h.list).not.toHaveBeenCalled();
 expect(h.getEntry).not.toHaveBeenCalled();expect(h.listRevisions).not.toHaveBeenCalled();
});

it('fails safely on malformed links or a missing canonical target without loading the editor',async()=>{
 const {EditorialAdminPage}=await import('./EditorialAdminPage');
 browse('/amministrazione/?tipo=gym&scheda=king-rock-verona');
 let view=render(<EditorialAdminPage/>);
 await screen.findByText(/Questa scheda non è disponibile/);
 expect(h.lookup).not.toHaveBeenCalled();
 view.unmount();
 browse('/amministrazione/?tipo=gym&scheda=it-gym-9999');
 render(<EditorialAdminPage/>);
 await screen.findByText(/Questa scheda non è disponibile/);
 expect(h.lookup).toHaveBeenCalledTimes(1);
 expect(h.getEntry).not.toHaveBeenCalled();expect(h.listRevisions).not.toHaveBeenCalled();
});
