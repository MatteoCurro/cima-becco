import {cleanup,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {afterEach,expect,test,vi} from 'vitest';
import catalogue from '../../public/data/atlas/climbing-gyms-v1.json';

const f = vi.hoisted(()=>({
  user:null as {id:string}|null, allowed:false, imports:0,
  rpc: [] as {name:string; args:Record<string,unknown>}[],
  fetches: [] as string[],
  response: (_name:string,_args:Record<string,unknown>)=>({data:null as unknown,error:null}),
}));
vi.mock('../lib/auth',()=>({useAuthUser:()=>f.user}));
vi.mock('./SiteChrome',()=>({SiteHeader:()=> <header>Testata Cima Becco</header>,Wordmark:()=> <span>Cima Becco</span>}));
vi.mock('../lib/communityAccess',()=>({COMMUNITY_ACCOUNTS_READY:true}));
vi.mock('../lib/editorialCms',()=>({
  isEditorialAdmin:async()=>f.allowed,
  adapters:{cai:{label:'Sezioni CAI',fields:[]},gym:{label:'Palestre',fields:[]}},
  pageTargets:async()=>[],
}));
vi.mock('../lib/api',()=>({
  SUPABASE_CONFIGURED:true,
  supabase:{rpc:(name:string,args:Record<string,unknown>)=>{
    f.rpc.push({name,args});
    const result=Promise.resolve(f.response(name,args));
    return Object.assign(result,{abortSignal:(_signal:AbortSignal)=>result});
  }},
}));
vi.mock('./EditorialAdminMedia',async importOriginal=>{
  f.imports++;
  return importOriginal();
});

afterEach(()=>{
  cleanup();vi.unstubAllEnvs();vi.unstubAllGlobals();
  window.history.replaceState(null,'','/');
});

test('Media is lazy and denied until admin, then saves just the manually chosen album and stays there',async()=>{
  vi.stubEnv('VITE_EDITORIAL_ADMIN_ENABLED','true');
  vi.stubEnv('VITE_EDITORIAL_MEDIA_ENABLED','true');
  vi.stubEnv('VITE_EDITORIAL_ADMIN_WORKSPACE_ENABLED','true');
  f.user=null;f.allowed=false;f.imports=0;f.rpc.length=0;f.fetches.length=0;
  vi.stubGlobal('fetch',async(url:string)=>{
    f.fetches.push(url);
    if(url!=='/data/atlas/climbing-gyms-v1.json') throw Error('Unexpected request');
    return {ok:true,json:async()=>catalogue};
  });
  const king=catalogue.gyms.find(gym=>gym.slug==='king-rock-verona')!;
  const ids=king.media.filter(media=>media.kind==='photo').map(media=>media.url.split('/').pop()!);
  const album={revision:'7',cover_id:ids[0],ordered_ids:[ids[0],ids[3]],hidden_ids:[ids[2]]};
  f.response=(name,args)=>{
    if (name==='cima_gym_gallery_public' && args.p_atlas_id===null)
      return {data:[{atlas_id:king.id,...album}],error:null};
    if (name==='cima_gym_gallery_admin_get' && args.p_atlas_id===king.id)
      return {data:{inventory:ids,history:[album]},error:null};
    if (name==='cima_gym_gallery_admin_save') return {data:'8',error:null};
    throw Error('Unexpected RPC: '+name);
  };
  const {EditorialAdminPage}=await import('./EditorialAdminPage');
  window.history.replaceState(null,'','/amministrazione/?vista=media');
  render(<EditorialAdminPage />);
  expect(screen.getByText('Accedi con il tuo account per verificare i permessi.')).toBeTruthy();
  expect(f.fetches).toEqual([]);expect(f.rpc).toEqual([]);expect(f.imports).toBe(0);
  expect(screen.queryByRole('link',{name:'Libreria Media'})).toBeNull();
  cleanup();

  f.user={id:'fixture-editor'};
  render(<EditorialAdminPage />);
  await screen.findByText('Accesso riservato agli amministratori.');
  expect(f.fetches).toEqual([]);expect(f.rpc).toEqual([]);expect(f.imports).toBe(0);
  expect(screen.queryByRole('link',{name:'Libreria Media'})).toBeNull();
  cleanup();

  f.user={id:'fixture-admin'};f.allowed=true;
  window.history.replaceState(null,'','/amministrazione/?vista=elenco');
  render(<EditorialAdminPage />);
  const link=await screen.findByRole('link',{name:'Libreria Media'});
  expect(screen.getByRole('link',{name:'Sezioni CAI'}).getAttribute('aria-current')).toBe('page');
  expect(link.getAttribute('href')).toBe('/amministrazione/?vista=media');
  expect(f.fetches).toEqual([]);expect(f.rpc).toEqual([]);expect(f.imports).toBe(0);
  cleanup(); // Model native same-origin anchor navigation in JSDOM.
  window.history.replaceState(null,'',link.getAttribute('href')!);
  render(<EditorialAdminPage />);
  await screen.findByRole('heading',{name:'Media delle palestre'});
  expect(screen.getByRole('link',{name:'Libreria Media'}).getAttribute('aria-current')).toBe('page');
  expect(screen.getAllByRole('link',{name:'Sezioni CAI'})).toHaveLength(1);
  await waitFor(()=>expect(f.rpc.map(call=>call.name)).toEqual(['cima_gym_gallery_public']));
  expect(f.fetches).toEqual(['/data/atlas/climbing-gyms-v1.json']);expect(f.imports).toBe(1);
  expect(screen.getAllByRole('img')).toHaveLength(24);
  fireEvent.change(screen.getByRole('combobox',{name:'Palestra'}),{target:{value:king.id}});
  fireEvent.click(screen.getByRole('button',{name:'Cambia copertina'}));
  const review=screen.getByRole('region',{name:'Modifica copertina dell’album'});
  await within(review).findByRole('group',{name:'Scegli una foto approvata e visibile'});
  fireEvent.click(review.querySelector<HTMLInputElement>('input[value="'+ids[1]+'"]')!);
  expect(within(review).getByText('Anteprima, non ancora salvata')).toBeTruthy();
  expect(f.rpc.filter(call=>call.name==='cima_gym_gallery_admin_save')).toHaveLength(0);
  fireEvent.click(within(review).getByRole('button',{name:'Salva copertina'}));
  await screen.findByText('Copertina salvata: King Rock.');
  await waitFor(()=>expect(f.rpc.map(call=>call.name)).toEqual([
    'cima_gym_gallery_public','cima_gym_gallery_admin_get','cima_gym_gallery_admin_save','cima_gym_gallery_public',
  ]));
  expect(f.rpc[2].args).toEqual({
    p_atlas_id:king.id,p_expected_revision:'7',p_cover_id:ids[1],p_ordered_ids:album.ordered_ids,
    p_hidden_ids:album.hidden_ids,p_restore_revision:null,
  });
  expect(screen.getByRole<HTMLOptionElement>('option',{name:/King Rock/}).selected).toBe(true);
  expect(f.fetches).toHaveLength(1);
});

test('accepts a single canonical gym in the Media deep link and rejects ambiguous filters',async()=>{
  const {editorialMediaHref,readEditorialMediaView}=await import('../lib/editorialMediaNavigation');
  expect(editorialMediaHref('it-gym-0001')).toBe('/amministrazione/?vista=media&palestra=it-gym-0001');
  expect(readEditorialMediaView('?vista=media&palestra=it-gym-0001')).toEqual({gymId:'it-gym-0001'});
  expect(readEditorialMediaView('?vista=media&palestra=it-gym-0001&palestra=it-gym-0002')).toBeNull();
  expect(readEditorialMediaView('?vista=media&palestra=org%3Acai%3Asezione%3A1234')).toBeNull();
});
