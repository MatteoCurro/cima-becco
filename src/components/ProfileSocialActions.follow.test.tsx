import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import {expect,it,vi} from 'vitest';
const f=vi.hoisted(()=>({insert:vi.fn(async()=>({error:null}))}));
vi.mock('../lib/auth',()=>({useAuthUser:()=>({id:'person-a'})}));
vi.mock('../lib/api',()=>({supabase:{from:(table:string)=>{
 const query:any={select:()=>query,eq:()=>query,or:()=>query,maybeSingle:async()=>({data:null,error:null})};
 if(table==='cima_user_follows')query.insert=f.insert;
 return query;
}}}));
import {ProfileSocialActions} from './ProfileSocialActions';
it('segue un profilo senza richiedere amicizia',async()=>{
 render(<ProfileSocialActions userId="person-b"/>);
 fireEvent.click(await screen.findByRole('button',{name:'Segui'}));
 await waitFor(()=>expect(f.insert).toHaveBeenCalledWith({follower_id:'person-a',followed_id:'person-b'}));
 expect((await screen.findByRole('button',{name:'Non seguire più'})).getAttribute('aria-pressed')).toBe('true');
});
