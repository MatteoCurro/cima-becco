import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {ProfileSocialActions} from './ProfileSocialActions';
const mock=vi.hoisted(()=>({insert:vi.fn(),relation:null as null|Record<string,string>}));
vi.mock('../lib/auth',()=>({useAuthUser:()=>({id:'11111111-1111-1111-1111-111111111111'})}));
vi.mock('../lib/api',()=>({supabase:{from:(table:string)=>table==='cima_user_follows'?{select:()=>({eq:()=>({eq:()=>({maybeSingle:async()=>({data:null,error:null})})})})}:({select:()=>({or:()=>({maybeSingle:async()=>({data:mock.relation,error:null})})}),insert:(row:unknown)=>{mock.insert(row);return {select:()=>({single:async()=>({data:{id:'req',sender_id:'11111111-1111-1111-1111-111111111111',receiver_id:'22222222-2222-2222-2222-222222222222',status:'pending'},error:null})})};}})}}));
afterEach(()=>{cleanup();vi.clearAllMocks();mock.relation=null;});
it('invia una richiesta e non mostra la chat prima dell’accettazione',async()=>{
 render(<ProfileSocialActions userId="22222222-2222-2222-2222-222222222222"/>);
 fireEvent.click(await screen.findByRole('button',{name:'Chiedi amicizia'}));
 expect(mock.insert).toHaveBeenCalledWith({sender_id:'11111111-1111-1111-1111-111111111111',receiver_id:'22222222-2222-2222-2222-222222222222'});
 await screen.findByRole('button',{name:'Annulla richiesta'});expect(screen.queryByRole('link',{name:'Scrivi un messaggio'})).toBeNull();
});
