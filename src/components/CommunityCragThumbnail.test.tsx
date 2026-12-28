import {cleanup,render,screen} from '@testing-library/react';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {CommunityCragThumbnail} from './CommunityCragThumbnail';
const mock=vi.hoisted(()=>({eq:vi.fn(),download:vi.fn()}));
vi.mock('../lib/api',()=>({supabase:{from:()=>{
 const chain={select:()=>chain,eq:(...args:unknown[])=>{mock.eq(...args);return chain;},order:()=>chain,limit:()=>chain,maybeSingle:async()=>({data:{storage_path:'owner/photo.jpg'},error:null})};return chain;
 },storage:{from:()=>({download:mock.download})}}}));
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();mock.eq.mockClear();mock.download.mockReset();});
describe('anteprima falesia community',()=>{
 it('usa la foto pubblica della falesia corretta e conserva il fallback',async()=>{
  vi.stubGlobal('IntersectionObserver',undefined);vi.spyOn(URL,'createObjectURL').mockReturnValue('blob:foto');vi.spyOn(URL,'revokeObjectURL').mockImplementation(()=>{});mock.download.mockResolvedValue({data:new Blob(['foto']),error:null});
  render(<CommunityCragThumbnail siteId="falesia-1" fallback={<span>Immagine originale</span>}/>);
  expect(screen.getByText('Immagine originale')).toBeTruthy();
  expect(await screen.findByRole('img',{name:'Foto della falesia condivisa dalla community'})).toBeTruthy();
  expect(mock.eq).toHaveBeenCalledWith('site_id','falesia-1');expect(mock.eq).toHaveBeenCalledWith('status','approved');expect(mock.download).toHaveBeenCalledWith('owner/photo.jpg');
 });
});
