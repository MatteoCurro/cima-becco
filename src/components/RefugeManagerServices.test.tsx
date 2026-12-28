import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
const fixture=vi.hoisted(()=>({calls:[] as unknown[],rows:[{service:'wifi',available:true,updated_at:'2026-12-28T10:00:00Z'}]}));
vi.mock('../lib/api',()=>({supabase:{from:()=>({select:()=>({eq(){return this},abortSignal:async()=>({data:fixture.rows,error:null})})}),rpc:async(...args:unknown[])=>{fixture.calls.push(args);return {error:null};}}}));
import {RefugeManagerServices,RefugePublicServices} from './RefugeManagerServices';
afterEach(()=>{cleanup();fixture.calls.length=0;});
it('shows a verified manager declaration with its attribution',async()=>{
 render(<RefugePublicServices atlasId="cai:123"/>);
 expect(await screen.findByText('Servizi dichiarati dal gestore')).toBeTruthy();
 expect(screen.getByText('Wi-Fi')).toBeTruthy();expect(screen.getByText('Disponibile')).toBeTruthy();
});
it('saves an explicit disabled value and can clear it to unknown',async()=>{
 render(<RefugeManagerServices atlasId="cai:123"/>);
 const wifi=await screen.findByRole('switch',{name:'Wi-Fi'});
 expect((wifi as HTMLInputElement).checked).toBe(true);
 fireEvent.click(wifi);
 await waitFor(()=>expect(fixture.calls).toContainEqual(['cima_org_set_refuge_service',{p_atlas_id:'cai:123',p_service:'wifi',p_available:false}]));
 await waitFor(()=>expect((wifi as HTMLInputElement).disabled).toBe(false));
 fireEvent.click(screen.getAllByRole('button',{name:'Non indicato'})[0]);
 await waitFor(()=>expect(fixture.calls).toContainEqual(['cima_org_set_refuge_service',{p_atlas_id:'cai:123',p_service:'wifi',p_available:null}]));
});
