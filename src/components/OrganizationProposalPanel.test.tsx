// @vitest-environment jsdom
import { afterEach,expect,it,vi } from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {OrganizationProposalPanel} from './OrganizationProposalPanel';

const f=vi.hoisted(()=>({user:null as null|{id:string}, target:vi.fn(), capability:vi.fn(), own:vi.fn(), submit:vi.fn()}));
vi.mock('../lib/auth',()=>({useAuthUser:()=>f.user}));
vi.mock('../lib/communityAccess',()=>({COMMUNITY_ACCOUNTS_READY:true}));
vi.mock('../lib/organizationClaims',()=>({activeTarget:f.target}));
vi.mock('./AuthModal',()=>({AuthModal:()=>null}));
vi.mock('../lib/editorialProposals',async importOriginal=>{
  const real=await importOriginal<typeof import('../lib/editorialProposals')>();
  return {...real,proposalCapability:f.capability,ownProposals:f.own,submitProposal:f.submit};
});
afterEach(()=>{cleanup();f.user=null;vi.resetAllMocks();});
const id='org:cai:sezione:1234';
it('does not request verification or expose proposal form to guests',async()=>{
  f.target.mockResolvedValue({active:true});
  render(<OrganizationProposalPanel kind="cai" atlasId={id}/>);
  await screen.findByRole('button',{name:'Accedi per contribuire'});
  expect(f.capability).not.toHaveBeenCalled();expect(f.own).not.toHaveBeenCalled();
  expect(screen.queryByRole('button',{name:'Invia proposta'})).toBeNull();
});
it('does not expose the form when real email eligibility is denied',async()=>{
  f.user={id:'unverified'};f.target.mockResolvedValue({active:true});f.capability.mockResolvedValue(false);
  render(<OrganizationProposalPanel kind="cai" atlasId={id}/>);
  fireEvent.click(await screen.findByRole('button',{name:'Apri proposta e stato'}));
  await screen.findByText('Verifica la tua email prima di inviare proposte.');
  expect(f.own).not.toHaveBeenCalled();expect(f.submit).not.toHaveBeenCalled();
  expect(screen.queryByRole('button',{name:'Invia proposta'})).toBeNull();
});
it('submits only the edited field and shows status without private source note',async()=>{
  f.user={id:'verified'};f.target.mockResolvedValue({active:true});f.capability.mockResolvedValue(true);f.own.mockResolvedValue([]);
  f.submit.mockResolvedValue({id:'mine',created_at:'2026-01-02T10:00:00Z',status:'pending',note:'Nota privata'});
  render(<OrganizationProposalPanel kind="cai" atlasId={id}/>);
  fireEvent.click(await screen.findByRole('button',{name:'Apri proposta e stato'}));
  fireEvent.change(await screen.findByRole('textbox',{name:'Descrizione'}),{target:{value:'   Testo corretto   '}});
  fireEvent.change(screen.getByRole('textbox',{name:'Motivo o fonte pubblica della correzione'}),{target:{value:'  Nuova pagina ufficiale  '}});
  fireEvent.click(screen.getByRole('button',{name:'Invia proposta'}));
  await screen.findByText(/Proposta ricevuta/);
  expect(f.submit).toHaveBeenCalledWith('cai',id,{description:'Testo corretto'},'Nuova pagina ufficiale');
  expect(screen.queryByText('Nota privata')).toBeNull();
});
