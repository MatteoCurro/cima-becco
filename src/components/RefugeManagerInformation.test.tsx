import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
const rpc=vi.fn(async(_name:string,_params:Record<string,unknown>)=>({data:'2026-12-30T08:00:00Z',error:null}));
vi.mock('../lib/api',()=>({supabase:{from:()=>({select:()=>({eq:()=>({abortSignal:()=>({maybeSingle:async()=>({data:null,error:null})})})})}),rpc:(name:string,params:Record<string,unknown>)=>rpc(name,params)}}));
import {RefugeManagerInformation} from './RefugeManagerInformation';
afterEach(()=>{cleanup();rpc.mockClear();});
it('pubblica le informazioni del rifugio affidato con il riferimento di versione',async()=>{
 render(<RefugeManagerInformation atlasId="cai:123"/>);
 fireEvent.change(await screen.findByLabelText('Presentazione'),{target:{value:'Un rifugio tra le montagne.'}});
 fireEvent.change(screen.getByLabelText('Sito web'),{target:{value:'https://example.org'}});
 fireEvent.click(screen.getByRole('button',{name:'Pubblica informazioni'}));
 expect(await screen.findByText('Informazioni pubblicate sulla scheda.')).toBeTruthy();
 expect(rpc).toHaveBeenCalledWith('cima_org_set_refuge_information',expect.objectContaining({p_atlas_id:'cai:123',p_expected_updated_at:null,p_description:'Un rifugio tra le montagne.',p_website:'https://example.org'}));
});
