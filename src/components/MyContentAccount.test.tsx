import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,expect,test,vi} from 'vitest';
import type {AuthUser} from '../lib/auth';
import {parseAccountHash} from '../lib/accountRoute';

const f=vi.hoisted(()=>({user:null as AuthUser|null,confirmed:false,management:true,reads:[] as unknown[][]}));
vi.mock('../lib/auth',()=>({useAuthUser:()=>f.user,acceptSuggestedUsername:async()=>{throw Error('No writes in fixture');}}));
vi.mock('../lib/myRoutes',()=>({useMyRoutes:()=>({routes:[],error:null,reload:()=>{}})}));
vi.mock('./AtlasIcon',()=>({AtlasIcon:()=>null}));
vi.mock('./SiteChrome',()=>({SiteHeader:()=> <header>Testata Cima Becco</header>}));
vi.mock('./AccountIdentity',()=>({AccountIdentity:()=>null}));
vi.mock('./AccountParts',()=>({Breadcrumb:()=>null}));
vi.mock('./AccountRoutes',()=>({AccountRoutes:()=>null}));
vi.mock('./AccountSaved',()=>({AccountSaved:()=>null}));
vi.mock('./AccountStats',()=>({AccountStats:()=>null}));
vi.mock('./AccountCompleted',()=>({AccountCompleted:()=> <p>Imprese esistenti</p>}));
vi.mock('./ClimbingModerationPanel',()=>({ClimbingModerationPanel:()=>null}));
vi.mock('./AuthModal',()=>({AuthModal:()=>null}));
vi.mock('./PublicProfileSettings',()=>({PublicProfileSettings:()=> <p>Impostazioni reali del profilo</p>}));
vi.mock('../cimabecco-v1/DossierPageShell',()=>({DossierPageShell:({children,stage}:{children:React.ReactNode;stage:React.ReactNode})=><>{stage}{children}</>}));
vi.mock('./ClimbingContributionHistory',()=>({
  ClimbingContributionHistory:({userId}:{userId:string})=><p>Le mie modifiche alle falesie: {userId}</p>,
}));
vi.mock('../lib/organizationClaimRequest',()=>({
  canonicalClaimScope:({kind,atlasId}:{kind:string;atlasId:string})=>kind==='gym'&&/^it-gym-[0-9]+$/.test(atlasId),
  verifiedSession:async(id:string)=>({token:'unused-local-fixture',confirmed:id==='owner-test'&&f.confirmed}),
}));
vi.mock('../lib/editorialNavigation',async loadActual=>({
  ...await loadActual<typeof import('../lib/editorialNavigation')>(),
  get DOSSIER_MANAGEMENT_ENABLED(){return f.management;},
}));
vi.mock('../lib/api',()=>({
  SUPABASE_CONFIGURED:false,
  COMMUNITY_ARCHIVE_ENABLED:false,errorText:()=> 'Errore',
  supabase:{from:(name:string)=>{
    const calls:unknown[][]=[];
    let start=0;
    f.reads.push(['from',name,calls]);
    const q={abortSignal:(signal:AbortSignal)=>{
      calls.push(['signal',signal]);
      const data=Array.from({length:start===0?21:1},(_,i)=>{
        const n=start+i;
        const id='it-gym-'+String(n+1).padStart(4,'0');
        return {id:'fixture-'+n,kind:'gym',atlas_id:id,role:n?'editor':'manager',
          cima_org_targets:{kind:'gym',atlas_id:id,active:true,slug:n?'sala-'+n:'king-rock-verona',display_name:n?'Sala '+n:'King Rock'}};
      });
      return Promise.resolve({error:null,data});
    }} as Record<string,unknown>;
    for(const k of ['select','eq','is','lte','or','order','range','setHeader'])
      q[k]=(...args:unknown[])=>{calls.push([k,...args]);if(k==='range')start=Number(args[0]);return q;};
    return q;
  }},
}));

afterEach(()=>{cleanup();vi.unstubAllEnvs();window.history.replaceState(null,'','/');});

test('private account links reach real sections; only an authorized paged list offers management',async()=>{
  vi.stubEnv('VITE_EDITORIAL_ACCOUNT_WORKSPACE_ENABLED','true');
  f.user=null;f.confirmed=false;f.management=true;f.reads.length=0;
  window.history.replaceState(null,'','/#account/assegnazioni');
  expect(parseAccountHash(window.location.hash)?.page).toBe('account');
  const {AccountPage}=await import('./AccountPage');
  const view=render(<AccountPage />);
  expect(screen.queryByRole('navigation',{name:'I miei contenuti'})).toBeNull();
  expect(f.reads).toEqual([]);

  const user:AuthUser={id:'owner-test',username:'nick-attuale',email:'fixture@example.test',
    providers:[],avatarUrl:null,createdAt:''};
  f.user=user;view.rerender(<AccountPage />);
  expect(screen.getByRole('link',{name:'Schede assegnate'}).getAttribute('aria-current')).toBe('page');
  expect(screen.getByRole('heading',{name:'Schede assegnate',level:1})).toBeTruthy();
  expect(screen.queryByText('COMMUNITY / IL MIO BECCO')).toBeNull();
  await screen.findByText('Schede assegnate non disponibili.');
  expect(f.reads).toEqual([]);

  f.confirmed=true;
  fireEvent.click(screen.getByRole('button',{name:'Riprova'}));
  expect((await screen.findByRole('link',{name:'King Rock'})).getAttribute('href')).toBe('/palestre/king-rock-verona/');
  expect(screen.getByRole('link',{name:'Gestisci scheda: King Rock'}).getAttribute('href')).toBe('/gestione/?tipo=gym&scheda=it-gym-0001');
  expect(screen.queryByRole('link',{name:'Sala 20'})).toBeNull();
  const calls=f.reads[0][2] as unknown[][];
  expect(f.reads[0][1]).toBe('cima_org_assignments');
  expect(calls).toContainEqual(['eq','user_id','owner-test']);
  expect(calls).toContainEqual(['is','revoked_at',null]);
  expect(calls).toContainEqual(['eq','cima_org_targets.active',true]);
  expect(calls).toContainEqual(['range',0,20]);

  f.management=false;
  fireEvent.click(screen.getByRole('button',{name:'Successiva'}));
  expect(await screen.findByRole('link',{name:'Sala 20'})).toBeTruthy();
  expect(screen.queryByRole('link',{name:'Gestisci scheda: Sala 20'})).toBeNull();
  expect(f.reads[1][2]).toContainEqual(['range',20,40]);
  expect((screen.getByRole('button',{name:'Successiva'}) as HTMLButtonElement).disabled).toBe(true);

  const go=(hash:string)=>{window.history.pushState(null,'',hash);fireEvent(window,new Event('hashchange'));};
  const contributions=screen.getByRole('link',{name:'Proposte e contributi'}).getAttribute('href')!;
  go(contributions);
  expect(screen.getByText('Le mie modifiche alle falesie: owner-test')).toBeTruthy();
  expect(screen.queryByText('Imprese esistenti')).toBeNull();
  go('#account');
  expect(screen.getByText('Impostazioni reali del profilo')).toBeTruthy();
  expect(screen.getByText('Imprese esistenti')).toBeTruthy();
  expect(screen.getByRole('link',{name:'Impostazioni del profilo'}).getAttribute('href')).toBe('/#settings/profile');

  f.user={...user,id:'other-test'};
  view.rerender(<AccountPage />);go('#account/assegnazioni');
  await screen.findByText('Schede assegnate non disponibili.');
  expect(screen.queryByRole('link',{name:'King Rock'})).toBeNull();
  expect(f.reads).toHaveLength(2);
});
