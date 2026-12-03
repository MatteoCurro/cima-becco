// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { OrganizationClaimPanel } from './OrganizationClaimPanel';
const f = vi.hoisted(()=>({user:null as null | {id:string}, target:vi.fn(), own:vi.fn(), send:vi.fn()}));
vi.mock('../lib/auth',()=>({useAuthUser:()=>f.user}));
vi.mock('../lib/communityAccess',()=>({COMMUNITY_ACCOUNTS_READY:true}));
vi.mock('./AuthModal',()=>({AuthModal:()=>null}));
vi.mock('../lib/organizationClaims',()=>({activeTarget:f.target,ownClaims:f.own,requestClaim:f.send,claimStatus:{requested:'In verifica'}}));
afterEach(()=>{cleanup();f.user=null;vi.resetAllMocks();});
it('does not request private claim rows for guests',async()=>{
  f.target.mockResolvedValue({active:true});
  render(<OrganizationClaimPanel kind="cai" atlasId="org:cai:sezione:1234" />);
  await screen.findByRole('button',{name:'Accedi'});
  expect(f.own).not.toHaveBeenCalled();expect(f.send).not.toHaveBeenCalled();
});
it('sends a claim with the stable atlas key, then displays only its status',async()=>{
  f.target.mockResolvedValue({active:true});
  f.user={id:'owner'};
  f.own.mockResolvedValueOnce([]).mockResolvedValue([{status:'requested',evidence_note:'PRIVATE TEST NOTE'}]);
  f.send.mockResolvedValue(undefined);
  render(<OrganizationClaimPanel kind="gym" atlasId="it-gym-0001" />);
  const field=await screen.findByRole('textbox');
  fireEvent.change(field,{target:{value:'   Rappresento la struttura, sito istituzionale    '}});
  fireEvent.click(screen.getByRole('button',{name:'Invia richiesta'}));
  await screen.findByText('In verifica');
  expect(f.own).toHaveBeenLastCalledWith('owner','gym','it-gym-0001');
  expect(f.send).toHaveBeenCalledWith('gym','it-gym-0001','Rappresento la struttura, sito istituzionale');
  expect(screen.queryByText('PRIVATE TEST NOTE')).toBeNull();
});
