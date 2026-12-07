// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PublicProfileSettings } from './PublicProfileSettings';
const f=vi.hoisted(()=>({user:{id:'fixture-owner',username:'rocky'},row:null as null|{display_name:string;bio:string;is_public:boolean;show_saved_routes:boolean},calls:[] as string[],failInsert:false}));
vi.mock('../lib/auth',()=>({useAuthUser:()=>f.user}));
vi.mock('../lib/saved',()=>({useSavedRoutes:()=>new Set(['osm-hiking-123'])}));
vi.mock('../lib/api',()=>({SUPABASE_CONFIGURED:true,supabase:{from:(table:string)=>{
  if(table==='cima_public_profiles')return {
    select:()=>({eq:()=>({maybeSingle:async()=>({data:f.row,error:null})})}),
    upsert:async(row:{is_public:boolean;show_saved_routes:boolean})=>{f.calls.push('profile:'+row.is_public+':'+row.show_saved_routes);return {error:null};},
    update:(row:{show_saved_routes:boolean})=>({eq:()=>({eq:()=>({select:()=>({maybeSingle:async()=>{f.calls.push('share:'+row.show_saved_routes);return {data:{show_saved_routes:true},error:null};}})})})}),
  };
  if(table==='cima_public_saved_routes')return {
    delete:()=>({eq:async()=>{f.calls.push('clear');return {error:null};}}),
    insert:async()=>{f.calls.push('insert');return {error:f.failInsert?new Error('fixture'):null};},
  };
  throw Error('Unexpected '+table);
}}}));
afterEach(()=>{cleanup();f.calls.length=0;f.row=null;f.failInsert=false;});
it('does not present a missing profile as already published',async()=>{
  render(<PublicProfileSettings/>);
  await screen.findByText(/Non pubblicato/);
  expect(screen.queryByRole('link',{name:/Apri il profilo pubblico/})).toBeNull();
  expect((screen.getByRole('checkbox',{name:/Profilo visibile/}) as HTMLInputElement).checked).toBe(false);
});
it('keeps saved-route projection hidden until the refresh completes',async()=>{
  f.row={display_name:'rocky',bio:'',is_public:true,show_saved_routes:true};
  render(<PublicProfileSettings/>);
  await screen.findByText(/Stato attuale/);
  fireEvent.click(screen.getByRole('button',{name:'Salva visibilità e biografia'}));
  await screen.findByText('Preferenze salvate. Il profilo è pubblico.');
  expect(f.calls).toEqual(['profile:true:false','clear','insert','share:true']);
});
it('does not enable sharing if rebuilding the list fails',async()=>{
  f.row={display_name:'rocky',bio:'',is_public:true,show_saved_routes:true};f.failInsert=true;
  render(<PublicProfileSettings/>);
  await screen.findByText(/Stato attuale/);
  fireEvent.click(screen.getByRole('button',{name:'Salva visibilità e biografia'}));
  await waitFor(()=>expect(screen.getByText(/condivisione dei preferiti non è stata confermata/)).toBeTruthy());
  expect(f.calls).toEqual(['profile:true:false','clear','insert']);
});
