import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,expect,test,vi} from 'vitest';
import type {AuthUser} from '../lib/auth';

const f=vi.hoisted(()=>({confirmed:false,reads:[] as unknown[][],saves:[] as string[]}));
vi.mock('../lib/auth',()=>({
  changeUsername:async(name:string)=>{f.saves.push(name);},
  removeAvatar:async()=>{}, uploadAvatar:async()=>{},
}));
vi.mock('../lib/myRoutes',()=>({useMyRoutes:()=>({routes:[],error:null,reload:()=>{}})}));
vi.mock('./PublicProfileSettings',()=>({PublicProfileSettings:()=>null}));
vi.mock('./ClimbingContributionHistory',()=>({
  ClimbingContributionHistory:({userId}:{userId:string})=><p>Le mie modifiche alle falesie: {userId}</p>,
}));
vi.mock('./AccountCompleted',()=>({AccountCompleted:({userId}:{userId:string})=><p>Le mie imprese: {userId}</p>}));
vi.mock('../lib/organizationClaimRequest',()=>({
  canonicalClaimScope:({kind,atlasId}:{kind:string;atlasId:string})=>kind==='gym'&&/^it-gym-[0-9]+$/.test(atlasId),
  verifiedSession:async(id:string)=>id==='owner-test'?{token:'unused-local-fixture',confirmed:f.confirmed}:null,
}));
vi.mock('../lib/api',()=>({
  ApiError:Error,errorText:()=> 'Errore',
  supabase:{from:(name:string)=>{
    const calls:unknown[][]=[];
    f.reads.push(['from',name,calls]);
    const q={abortSignal:(signal:AbortSignal)=>{
      calls.push(['signal',signal]);
      return Promise.resolve({error:null,data:[{
        id:'fixture-assignment',kind:'gym',atlas_id:'it-gym-0001',role:'manager',
        cima_org_targets:{kind:'gym',atlas_id:'it-gym-0001',active:true,slug:'king-rock-verona',display_name:'King Rock'},
      }]});
    }} as Record<string,unknown>;
    for(const k of ['select','eq','is','lte','or','order','range','setHeader'])
      q[k]=(...args:unknown[])=>{calls.push([k,...args]);return q;};
    return q;
  }},
}));

afterEach(()=>cleanup());

test('private workspace keeps the existing profile draft and reads only the confirmed owner’s active assignments',async()=>{
  f.confirmed=false;f.reads.length=0;f.saves.length=0;
  const {MyContentAccount}=await import('./MyContentAccount');
  const view=render(<MyContentAccount user={null} />);
  expect(screen.getByText('Accedi per aprire i tuoi contenuti.')).toBeTruthy();
  expect(screen.queryByRole('navigation',{name:'Sezioni dei miei contenuti'})).toBeNull();
  expect(f.reads).toEqual([]);

  const user:AuthUser={id:'owner-test',username:'nick-attuale',email:'fixture@example.test',
    providers:[],avatarUrl:null,createdAt:''};
  view.rerender(<MyContentAccount user={user} />);
  expect(screen.getByRole('button',{name:'Upload new photo'})).toBeTruthy();
  fireEvent.change(screen.getByRole('textbox',{name:'Username'}),{target:{value:'nome-prova'}});
  fireEvent.click(screen.getByRole('button',{name:'Schede assegnate'}));
  await screen.findByText('Schede assegnate non disponibili.');
  expect(f.reads).toEqual([]); // Non confermato: nemmeno SELECT sulla tabella.

  f.confirmed=true;
  fireEvent.click(screen.getByRole('button',{name:'Riprova'}));
  expect((await screen.findByRole('link',{name:'King Rock'})).getAttribute('href')).toBe('/palestre/king-rock-verona/');
  expect(screen.getByText('Gestore · Palestra')).toBeTruthy();
  expect(f.reads).toHaveLength(1);
  const calls=f.reads[0][2] as unknown[][];
  expect(f.reads[0][1]).toBe('cima_org_assignments');
  expect(calls.some(args=>JSON.stringify(args)===JSON.stringify(['eq','user_id','owner-test']))).toBe(true);
  expect(calls.some(args=>JSON.stringify(args)===JSON.stringify(['is','revoked_at',null]))).toBe(true);
  expect(calls.some(args=>JSON.stringify(args)===JSON.stringify(['eq','cima_org_targets.active',true]))).toBe(true);
  expect(calls.some(args=>JSON.stringify(args)===JSON.stringify(['range',0,20]))).toBe(true);

  fireEvent.click(screen.getByRole('button',{name:'Bozze e contributi'}));
  expect(screen.getByText('Le mie modifiche alle falesie: owner-test')).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'Attività'}));
  expect(screen.getByText('Le mie imprese: owner-test')).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'Profilo'}));
  expect(screen.getByRole<HTMLInputElement>('textbox',{name:'Username'}).value).toBe('nome-prova');
  expect(f.saves).toEqual([]);
  view.rerender(<MyContentAccount user={{...user,id:'other-test',username:'altro-nome'}} />);
  expect(screen.getByRole<HTMLInputElement>('textbox',{name:'Username'}).value).toBe('altro-nome');
});
