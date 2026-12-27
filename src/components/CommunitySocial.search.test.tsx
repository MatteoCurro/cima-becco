import {fireEvent,render,screen} from '@testing-library/react';
import {expect,it,vi} from 'vitest';
const calls=vi.hoisted(()=>({filters:[] as unknown[][]}));
vi.mock('../lib/api',()=>({supabase:{from:(table:string)=>{
 const result=table==='cima_public_profiles'?[{user_id:'other',display_name:'alpinista'}]:[];
 const builder:any={then:(resolve:(value:unknown)=>void)=>Promise.resolve({data:result,error:null}).then(resolve)};
 for(const name of ['select','eq','neq','ilike','order','limit'])builder[name]=(...args:unknown[])=>{calls.filters.push([table,name,...args]);return builder;};
 return builder;
}}}));
import {CommunitySocial} from './CommunitySocial';
it('cerca solo profili pubblici e porta al profilo da cui chiedere amicizia',async()=>{
 render(<CommunitySocial userId="me"/>);
 fireEvent.change(screen.getByLabelText('Nickname'),{target:{value:'alpi'}});
 fireEvent.click(screen.getByRole('button',{name:'Cerca'}));
 expect((await screen.findByRole('link',{name:'@alpinista ↗'})).getAttribute('href')).toContain('#profilo/alpinista');
 expect(calls.filters).toContainEqual(['cima_public_profiles','eq','is_public',true]);
 expect(calls.filters).toContainEqual(['cima_public_profiles','neq','user_id','me']);
 expect(calls.filters).toContainEqual(['cima_public_profiles','ilike','display_name','alpi%']);
});
