import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,render,screen} from '@testing-library/react';
import {CommunityEditorialIndex} from './CommunityEditorialIndex';
const id='87d1c6f4-b073-4e16-a5b1-e53c838c71a9';
vi.mock('../lib/api',()=>({SUPABASE_CONFIGURED:true,supabase:{rpc:()=>({abortSignal:async()=>({data:[{id:'87d1c6f4-b073-4e16-a5b1-e53c838c71a9',kind:'cai',slug:'mestre',organization:'CAI Mestre',title:'Corso roccia',body:'Descrizione del corso',published_at:'2026-12-01T10:00:00Z',location_name:'Mestre',location_municipality:null,fee_minor:null,places_available:null,sessions:[]}],error:null})})}}));
vi.mock('../lib/pageTitle',()=>({usePageTitle:vi.fn()}));
vi.mock('./SiteChrome',()=>({SiteHeader:()=>null,SiteFooter:()=>null,Wordmark:()=>null}));
afterEach(()=>{cleanup();vi.unstubAllEnvs();vi.unstubAllGlobals();history.replaceState(null,'','/');});
it('apre un corso pubblicato dal suo indirizzo e collega l’organizzazione',async()=>{
 vi.stubEnv('VITE_ORG_BOARD_PUBLICATION_ENABLED','true');
 vi.stubGlobal('fetch',vi.fn(async()=>({ok:true,json:async()=>({isPublished:true,entities:[]})})));
 history.replaceState(null,'','/corsi/?contenuto='+id);
 render(<CommunityEditorialIndex kind="course"/>);
 expect(await screen.findByRole('heading',{name:'Corso roccia'})).toBeTruthy();
 expect(screen.getByText('Descrizione del corso')).toBeTruthy();
 expect(screen.getByRole('link',{name:'CAI Mestre'}).getAttribute('href')).toBe('/sezioni-cai/mestre/');
});
