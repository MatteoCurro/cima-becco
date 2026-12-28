import {render,screen} from '@testing-library/react';
import {expect,it,vi} from 'vitest';
const calls=vi.hoisted(()=>({filters:[] as unknown[][]}));
vi.mock('../lib/api',()=>({supabase:{from:(table:string)=>{
 const rows:Record<string,unknown[]>={cima_friendships:[],cima_social_blocks:[],cima_user_follows:[{followed_id:'other'}],cima_public_profiles:[{user_id:'other',display_name:'alpinista'}],cima_community_tracks:[{id:'track-1',owner_id:'other',title:'Giro sulle Dolomiti',activity:'hike',created_at:'2026-01-01T10:00:00Z'}]};
 const query:any={then:(resolve:(value:unknown)=>void)=>Promise.resolve({data:rows[table]??[],error:null}).then(resolve)};
 for(const name of ['select','eq','in','order','limit'])query[name]=(...args:unknown[])=>{calls.filters.push([table,name,...args]);return query;};
 return query;
}}}));
import {CommunitySocial} from './CommunitySocial';
it('mostra le tracce pubbliche delle persone seguite',async()=>{
 render(<CommunitySocial userId="me"/>);
 expect((await screen.findByRole('link',{name:'Giro sulle Dolomiti'})).getAttribute('href')).toBe('/#attivita/track-1');
 expect(calls.filters).toContainEqual(['cima_community_tracks','eq','visible',true]);
 expect(calls.filters).toContainEqual(['cima_community_tracks','in','owner_id',['other']]);
});
