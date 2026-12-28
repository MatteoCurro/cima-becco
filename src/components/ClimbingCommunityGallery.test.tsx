import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {afterEach,describe,expect,it,vi} from 'vitest';
const mock=vi.hoisted(()=>({created:false,submit:vi.fn(async()=>{mock.created=true;return 'contribution';})}));
vi.mock('../lib/auth',()=>({useAuthUser:()=>({id:'owner'})}));
vi.mock('../lib/climbingContributions',()=>({submitClimbingContribution:mock.submit}));
vi.mock('./ClimbingTopoEditorV2',()=>({ClimbingTopoEditorV2:({initialRouteId,routes}:{initialRouteId:string;routes:{id:string;name:string}[]})=><div>Editor pronto: {routes.find(route=>route.id===initialRouteId)?.name}</div>}));
vi.mock('../lib/api',()=>({supabase:{from:(table:string)=>{
 const result=()=>table==='cima_climbing_photos'?[{id:'11111111-1111-4111-8111-111111111111',site_id:'site',owner_id:'owner',storage_path:'photo.jpg',caption:'',status:'approved'}]:table==='climbing_entity_state'&&mock.created?[{entity_id:'community:route:22222222-2222-4222-8222-222222222222',entity_kind:'route',facts:{name:'Spigolo del sole',gradeReported:'6a'},version:1}]:[];
 const chain:Record<string,unknown>={select:()=>chain,eq:()=>chain,or:()=>chain,order:()=>chain,in:()=>chain,contains:()=>chain,limit:()=>chain,single:async()=>({data:{entity_id:'community:route:22222222-2222-4222-8222-222222222222'},error:null}),then:(resolve:(value:unknown)=>void)=>Promise.resolve({data:result(),error:null}).then(resolve)};return chain;
 },storage:{from:()=>({download:async()=>({data:new Blob(['photo']),error:null})})}}}));
describe('foto e vie della community',()=>{
 afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();mock.created=false;mock.submit.mockClear();});
 it('consente di nominare e graduare una via prima di aprire il disegno',async()=>{
  vi.stubGlobal('IntersectionObserver',undefined);vi.spyOn(URL,'createObjectURL').mockReturnValue('blob:foto');vi.spyOn(URL,'revokeObjectURL').mockImplementation(()=>{});
  const {ClimbingCommunityGallery}=await import('./ClimbingCommunityGallery');render(<ClimbingCommunityGallery siteId="site" routes={[]} onSignIn={()=>{}}/>);
  fireEvent.click(await screen.findByRole('button',{name:'＋ Disegna una nuova via'}));
  fireEvent.change(screen.getByLabelText('Nome'),{target:{value:'Spigolo del sole'}});fireEvent.change(screen.getByLabelText(/Grado/),{target:{value:'6a'}});
  fireEvent.click(screen.getByRole('button',{name:'Continua e disegna →'}));
  await waitFor(()=>expect(mock.submit).toHaveBeenCalledWith(expect.objectContaining({kind:'route',patch:{name:'Spigolo del sole',gradeReported:'6a',gradeSystemReported:'Francese',parentId:'site'}})));
  expect(await screen.findByText('Editor pronto: Spigolo del sole')).toBeTruthy();
  expect(screen.queryByRole('img',{name:'Fotografia della falesia'})).toBeNull();
 });
});
