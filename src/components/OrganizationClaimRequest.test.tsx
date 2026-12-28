// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { OrganizationClaimRequest } from './OrganizationClaimRequest';
const f=vi.hoisted(()=>({user:vi.fn(),read:vi.fn(),send:vi.fn()}));
vi.mock('../lib/auth',()=>({useAuthUser:f.user}));
vi.mock('../lib/communityAccess',()=>({COMMUNITY_ACCOUNTS_READY:true}));
vi.mock('../lib/organizationClaimRequest',async load=>{
 const actual=await load<typeof import('../lib/organizationClaimRequest')>();
 return {...actual,readOwnClaim:f.read,sendOwnClaim:f.send};
});
afterEach(()=>{cleanup();vi.resetAllMocks();});
const gym={kind:'gym' as const,atlasId:'it-gym-0001'};

it('renders no trigger or read when anonymous or not canonically scoped',()=>{
 f.user.mockReturnValue(null);
 const m=render(<OrganizationClaimRequest {...gym}/>);
 expect(screen.queryByRole('button',{name:'Chiedi la gestione'})).toBeNull();
 f.user.mockReturnValue({id:'person'});
 m.rerender(<OrganizationClaimRequest kind="cai" atlasId="cai-cuneo"/>);
 expect(f.read).not.toHaveBeenCalled();
});

it('submits only evidence for the displayed verified dossier and shows pending without management privileges',async()=>{
 f.user.mockReturnValue({id:'person'});
 f.read.mockResolvedValue({mode:'ready',own:null});
 f.send.mockResolvedValue('requested');
 render(<OrganizationClaimRequest {...gym}/>);
 fireEvent.click(await screen.findByRole('button',{name:'Chiedi la gestione'}));
 expect((screen.getByRole('button',{name:'Invia richiesta'}) as HTMLButtonElement).disabled).toBe(true);
 fireEvent.change(screen.getByRole('textbox',{name:/Prova di delega/}),{target:{value:' https://www.example.test/delega ' }});
 fireEvent.click(screen.getByRole('button',{name:'Invia richiesta'}));
 await screen.findByText(/Richiesta in verifica/);
 expect(f.send).toHaveBeenCalledWith(gym,'person','https://www.example.test/delega',expect.any(AbortSignal));
 expect(screen.queryByRole('button',{name:/gestisci|modifica/i})).toBeNull();
});

it('a verified-account limitation precedes posting and a switched target or user cannot see the previous status',async()=>{
 f.user.mockReturnValue({id:'person'});
 let release!:(v:unknown)=>void;
 f.read.mockImplementationOnce(()=>new Promise(r=>{release=r;})).mockResolvedValueOnce({mode:'unverified'});
 const m=render(<OrganizationClaimRequest {...gym}/>);
 const previousSignal=f.read.mock.calls[0][2] as AbortSignal;
 f.user.mockReturnValue({id:'other'});
 m.rerender(<OrganizationClaimRequest kind="cai" atlasId="org:cai:sezione:1234"/>);
 expect(previousSignal.aborted).toBe(true);
 release({mode:'ready',own:{status:'approved'}});
 await screen.findByText(/Conferma l’email/);
 expect(screen.queryByText(/Richiesta approvata/)).toBeNull();
 expect(screen.queryByRole('button',{name:'Chiedi la gestione'})).toBeNull();
});

it('reloads only the applicant status after duplicate and offers no resubmission',async()=>{
 f.user.mockReturnValue({id:'person'});
 f.read.mockResolvedValueOnce({mode:'ready',own:null}).mockResolvedValueOnce({mode:'ready',own:{status:'rejected'}});
 f.send.mockResolvedValueOnce('duplicate');
 render(<OrganizationClaimRequest {...gym}/>);
 fireEvent.click(await screen.findByRole('button',{name:'Chiedi la gestione'}));
 fireEvent.change(screen.getByRole('textbox',{name:/Prova di delega/}),{target:{value:'Evidence at verified official office'}});
 fireEvent.click(screen.getByRole('button',{name:'Invia richiesta'}));
 await screen.findByText('Richiesta non approvata.');
 expect(screen.queryByRole('button',{name:'Invia richiesta'})).toBeNull();
 await waitFor(()=>expect(f.send).toHaveBeenCalledTimes(1));
});

it('takes an assigned refuge manager directly to its management page',async()=>{
 f.user.mockReturnValue({id:'person'});
 f.read.mockResolvedValue({mode:'assigned'});
 render(<OrganizationClaimRequest kind="refuge" atlasId="osm:way:183203075"/>);
 const link=await screen.findByRole('link',{name:'Gestisci la scheda'});
 expect(link.getAttribute('href')).toContain('#account/gestisci?tipo=refuge&scheda=osm%3Away%3A183203075');
 expect(screen.queryByRole('button',{name:'Chiedi la gestione'})).toBeNull();
});
