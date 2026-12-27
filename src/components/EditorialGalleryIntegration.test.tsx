import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, render,screen,fireEvent,within,waitFor } from '@testing-library/react';

const f = vi.hoisted(() => ({ rpc:vi.fn(), admin:vi.fn(), targets:vi.fn(), user:vi.fn() }));
vi.mock('../lib/api', () => ({ SUPABASE_CONFIGURED:true, COMMUNITY_ARCHIVE_ENABLED:false, supabase:{ rpc:f.rpc } }));
vi.mock('../lib/auth', () => ({ useAuthUser:f.user }));
vi.mock('../lib/communityAccess', () => ({ COMMUNITY_ACCOUNTS_READY:true }));
vi.mock('./GenericCommunityPhotoSection',()=>({GenericCommunityPhotoSection:()=>null}));
vi.mock('./AuthModal', () => ({ AuthModal:()=>null }));
vi.mock('./AlpineAtlasMap', () => ({ AlpineAtlasMap:()=>null }));
vi.mock('../lib/editorialCms',async importOriginal=>{
  const actual = await importOriginal<typeof import('../lib/editorialCms')>();
  return {...actual,isEditorialAdmin:f.admin,pageTargets:f.targets,getEntry:async()=>null,listRevisions:async()=>[]};
});

const id = 'it-gym-111';
const gym = { id, slug:'gallery-gym', name:'Palestra prova', city:'Roma', region:'Lazio', address:'Via Prova',
  description:'Descrizione statica', disciplines:['boulder'], position:null, height:null, sources:['https://example.test/'],
  media:[{kind:'photo', caption:'Parete',url:'/media/gyms/gallery-gym/parete.webp',source:'https://example.test/',
    author:'Autore prova',license:'CC BY',licenseUrl:'https://example.test/license',subjectVerified:true,reuseAllowed:true}],
};
const gymTarget = {kind:'gym',atlas_id:id,slug:gym.slug,display_name:gym.name,active:true};
const caiTarget = {kind:'cai',atlas_id:'org:cai:sezione:1234',slug:'cai-prova',display_name:'CAI prova',active:true};
beforeEach(()=>{
  vi.stubEnv('VITE_EDITORIAL_ADMIN_ENABLED','true');
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:true,json:async()=>({gyms:[gym]})}));
  f.user.mockReturnValue({id:'fixture-admin',username:'Admin di prova'});
  f.admin.mockResolvedValue(true);
  f.targets.mockImplementation(async (kind: string)=>[kind==='gym' ? gymTarget : caiTarget]);
  f.rpc.mockImplementation((name: string)=>{
    if (name==='cima_gym_gallery_admin_get') return {abortSignal:async()=>({error:null,data:{inventory:['parete.webp'],history:[]}})};
    if (name==='cima_gym_gallery_admin_save') return Promise.resolve({error:null,data:'1'});
    return {abortSignal:async()=>({error:null,data:[]})};
  });
});
afterEach(()=>{
  cleanup(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.clearAllMocks(); window.history.replaceState(null,'','/');
});

it('mounts real photo controls only for the selected gym inside the authorized admin entry',async()=>{
  const { EditorialAdminPage } = await import('./EditorialAdminPage');
  window.history.replaceState(null,'','/amministrazione/?vista=elenco');
  render(<EditorialAdminPage />);
  fireEvent.click(await screen.findByRole('button',{name:'CAI prova'}));
  await screen.findByLabelText('Descrizione');
  expect(screen.queryByRole('region',{name:'Presentazione foto'})).toBeNull();
  await waitFor(()=>expect(f.rpc).toHaveBeenCalledWith('cima_cms_description_publication_get',{p_kind:'cai',p_atlas_id:caiTarget.atlas_id}));
  expect(f.rpc.mock.calls.some(([name])=>name==='cima_admin_description_proposals')).toBe(false);
  fireEvent.click(screen.getByRole('button',{name:'Proposte'}));
  await waitFor(()=>expect(f.rpc.mock.calls.map(([name,args])=>[name,args]).sort()).toEqual([
    ['cima_admin_description_proposals',{p_kind:'cai',p_atlas_id:caiTarget.atlas_id}],
    ['cima_cms_description_publication_get',{p_kind:'cai',p_atlas_id:caiTarget.atlas_id}],
  ]));
  fireEvent.click(screen.getByRole('button',{name:'Torna all’elenco'}));
  fireEvent.change(screen.getByLabelText('Tipo di scheda'),{target:{value:'gym'}});
  fireEvent.click(await screen.findByRole('button',{name:'Palestra prova'}));
  expect(screen.queryByRole('region',{name:'Presentazione foto'})).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Foto'}));
  const gallery = await screen.findByRole('region',{name:'Presentazione foto'});
  fireEvent.click(await within(gallery).findByRole('button',{name:'Usa come copertina'}));
  fireEvent.click(within(gallery).getByRole('button',{name:'Salva presentazione'}));
  await within(gallery).findByText('Presentazione salvata.');
  expect(f.rpc).toHaveBeenCalledWith('cima_gym_gallery_admin_get',{p_atlas_id:id});
  expect(f.rpc).toHaveBeenCalledWith('cima_gym_gallery_admin_save',{
    p_atlas_id:id,p_expected_revision:null,p_cover_id:'parete.webp',p_ordered_ids:['parete.webp'],p_hidden_ids:[],p_restore_revision:null,
  });
  fireEvent.click(screen.getByRole('button',{name:'Descrizione'}));
  const button = screen.getByRole('button',{name:'Salva nuova revisione'}) as HTMLButtonElement;
  expect(button.disabled).toBe(true);
});

it('does not fetch an admin gallery if the admin permission check denies the signed-in user',async()=>{
  f.admin.mockResolvedValue(false);
  const { EditorialAdminPage } = await import('./EditorialAdminPage');
  render(<EditorialAdminPage />);
  await screen.findByText('Accesso riservato agli amministratori.');
  expect(f.targets).not.toHaveBeenCalled();
  expect(f.rpc).not.toHaveBeenCalled();
});

it('keeps the public gym dossier free of authoring UI or admin reads',async()=>{
  window.history.replaceState(null,'','/palestre/gallery-gym/');
  f.user.mockReturnValue(null);
  const { GymsPage } = await import('./GymsPage');
  render(<GymsPage />);
  await screen.findByRole('heading',{name:'Palestra prova'});
  await waitFor(()=>expect(screen.getByRole('figure',{name:'Foto di Palestra prova'})).toBeTruthy());
  expect(screen.queryByRole('region',{name:'Presentazione foto'})).toBeNull();
  await waitFor(()=>expect(f.rpc.mock.calls.map(([name,args])=>[name,args]).sort()).toEqual([
    ['cima_cms_description_public',{p_kind:'gym',p_atlas_id:id}],
    ['cima_gym_gallery_public',{p_atlas_id:id}],
  ]));
});

it('keeps the existing gym photo and makes no panel reads when the release flag is OFF',async()=>{
  vi.resetModules();
  vi.stubEnv('VITE_EDITORIAL_ADMIN_ENABLED','false');
  window.history.replaceState(null,'','/palestre/gallery-gym/');
  const { GymsPage } = await import('./GymsPage');
  render(<GymsPage />);
  const fig=await screen.findByRole('figure',{name:'Foto di Palestra prova'});
  expect(within(fig).getByRole('img').getAttribute('src')).toContain('parete.webp');
  expect(screen.queryByRole('button',{name:'Chiedi la gestione'})).toBeNull();
  expect(f.rpc).not.toHaveBeenCalled();
});
