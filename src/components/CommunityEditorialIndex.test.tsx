import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {CommunityEditorialIndex} from './CommunityEditorialIndex';
vi.mock('../lib/api',()=>({SUPABASE_CONFIGURED:false,supabase:{}}));
vi.mock('../lib/pageTitle',()=>({usePageTitle:vi.fn()}));
vi.mock('./SiteChrome',()=>({SiteHeader:()=>null,SiteFooter:()=>null,Wordmark:()=>null}));
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
it('mostra i corsi CAI con fonte e inizio dichiarato, e filtra per organizzazione',async()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>({ok:true,json:async()=>({isPublished:true,entities:[{displayName:'CAI Mestre',courseListings:[{id:'course-1',title:'Corso roccia',sourceUrl:'https://example.org/corso',startsOn:'2027-01-05'}]}]})})));
 render(<CommunityEditorialIndex kind="course"/>);
 await screen.findByText('Corso roccia');
 fireEvent.click(screen.getByRole('button',{name:'Anteprima: Corso roccia'}));
 expect(screen.getByRole('link',{name:/Apri la fonte ufficiale/}).getAttribute('href')).toBe('https://example.org/corso');
 expect(screen.getAllByText(/iscrizioni/i).length).toBeGreaterThan(0);
 fireEvent.change(screen.getByRole('combobox',{name:'ORGANIZZAZIONE'}),{target:{value:'gym'}});
 expect(screen.getByText('Nessun risultato per questi filtri.')).toBeTruthy();
});
it('mostra gli annunci di corsi come annunci, senza attribuire una data di inizio',async()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>({ok:true,json:async()=>({isPublished:true,entities:[{displayName:'CAI Mestre',boardItems:[{id:'a',title:'Corso SA1',sourceUrl:'https://example.org/corso',category:'course_announcement',publishedOn:'2026-11-26'}]}]})})));
 render(<CommunityEditorialIndex kind="course"/>);await screen.findByText('Corso SA1');
 expect(screen.getByText(/Annuncio:.*inizio da verificare/)).toBeTruthy();
});
