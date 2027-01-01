import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
import {ClimbingCommunityGallery} from './ClimbingCommunityGallery';

const save=vi.hoisted(()=>vi.fn());
vi.mock('../lib/auth',()=>({useAuthUser:()=>({id:'owner'})}));
vi.mock('./ClimbingTopoCanvas',()=>({ClimbingTopoCanvas:({onAdd,points}:{onAdd:(p:{x:number;y:number})=>void;points:unknown[]})=>
  <button onClick={()=>onAdd({x:.2,y:.8-points.length*.2})}>Parete · {points.length} punti</button>}));
vi.mock('../lib/api',()=>({supabase:{
  rpc:(name:string,args:unknown)=>name==='cima_wall_save'?save(args):Promise.resolve({data:[],error:null}),
  from:(table:string)=>{
    const data=table==='cima_climbing_photos'?[{id:'p',site_id:'site',sector_id:'sector',owner_id:'owner',storage_path:'p.jpg',status:'approved',caption:''}]:[];
    const chain={select:()=>chain,eq:()=>chain,in:()=>chain,or:()=>chain,order:()=>chain,limit:()=>chain,
      then:(resolve:(result:unknown)=>void)=>Promise.resolve({data,error:null}).then(resolve)};
    return chain;
  },storage:{from:()=>({download:async()=>({data:new Blob(['foto']),error:null})})}
}}));
afterEach(()=>{cleanup();vi.restoreAllMocks();save.mockReset();});
it('mantiene punti, settore e richiesta dopo un errore e apre la seconda via sulla stessa foto',async()=>{
  // jsdom does not implement the native dialog lifecycle.
  HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};
  HTMLDialogElement.prototype.close=function(){this.removeAttribute('open');};
  vi.spyOn(URL,'createObjectURL').mockReturnValue('blob:foto');vi.spyOn(URL,'revokeObjectURL').mockImplementation(()=>{});
  save.mockResolvedValueOnce({error:{message:'unavailable'}}).mockResolvedValueOnce({data:{route_id:'cragguide:nuova',revision:1}});
  render(<ClimbingCommunityGallery siteId="site" parentId="sector" routes={[]} onSignIn={()=>{}}/>);
  fireEvent.click(await screen.findByRole('button',{name:'Disegna via'}));
  fireEvent.click(await screen.findByText('Parete · 0 punti'));fireEvent.click(screen.getByText('Parete · 1 punti'));
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Fine linea'));fireEvent.change(screen.getByLabelText('Nome della via'),{target:{value:'Spigolo del sole'}});
  const publish=screen.getByRole('button',{name:'Crea via e pubblica'});fireEvent.click(publish);
  await screen.findByRole('alert');fireEvent.click(publish);
  await screen.findByText('Spigolo del sole — linea pubblicata');
  expect(save.mock.calls[0][0]).toMatchObject({p_parent:'sector',p_photo:'p',p_route:null,p_name:'Spigolo del sole'});
  expect(save.mock.calls[1][0]).toEqual(save.mock.calls[0][0]);
  fireEvent.click(screen.getByText('Disegna un’altra via'));expect(screen.getByText('Parete · 0 punti')).toBeTruthy();
});
