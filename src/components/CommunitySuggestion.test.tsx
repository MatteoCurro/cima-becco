import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
const fixture=vi.hoisted(()=>({calls:[] as unknown[]}));
vi.mock('../lib/auth',()=>({useAuthUser:()=>({id:'user'})}));
vi.mock('../lib/api',()=>({supabase:{rpc:async(...args:unknown[])=>{fixture.calls.push(args);return {data:'123',error:null};}}}));
vi.mock('./AuthModal',()=>({AuthModal:()=>null}));
import {ContributionLauncher} from './CommunitySuggestion';
afterEach(()=>{cleanup();fixture.calls.length=0;});
it('submits a named place as a proposal without inventing a position',async()=>{
 render(<ContributionLauncher/>);
 fireEvent.click(screen.getByRole('button',{name:'Aggiungi un luogo o una traccia'}));
 fireEvent.change(screen.getByLabelText('Che cosa vuoi aggiungere?'),{target:{value:'gym'}});
 const name=screen.getByLabelText('Nome');name.focus();
 fireEvent.change(name,{target:{value:'Palestra prova'}});
 expect(document.activeElement).toBe(name);
 fireEvent.click(screen.getByRole('button',{name:'Invia proposta'}));
 await waitFor(()=>expect(fixture.calls).toContainEqual(['cima_submit_community_suggestion',{p_kind:'gym',p_name:'Palestra prova',p_latitude:null,p_longitude:null,p_note:''}]));
 expect(await screen.findByText(/Proposta inviata/)).toBeTruthy();
});
