// @vitest-environment jsdom
import { afterEach,expect,it,vi } from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {OrganizationProposalQueue} from './OrganizationProposalQueue';
const f=vi.hoisted(()=>({target:vi.fn(), entry:vi.fn(), queue:vi.fn(), review:vi.fn()}));
vi.mock('../lib/organizationClaims',()=>({activeTarget:f.target}));
vi.mock('../lib/editorialCms',async importOriginal=>{
  const real=await importOriginal<typeof import('../lib/editorialCms')>();return {...real,getEntry:f.entry};
});
vi.mock('../lib/editorialProposals',()=>({proposalQueue:f.queue,reviewProposal:f.review}));
afterEach(()=>{cleanup();vi.resetAllMocks();});
const row={id:'change',kind:'gym',atlas_id:'it-gym-0001',base_revision_id:'initial',patch:{website_url:'https://example.com/'},note:'Fonte pubblica',created_at:'2026-01-01T10:00:00Z'};
it('only loads the revision for an opened proposal and does not approve stale edits',async()=>{
  f.queue.mockResolvedValue([row]);f.target.mockResolvedValue({display_name:'Palestra test'});
  f.entry.mockResolvedValue({revision_id:'new',content:{website_url:'https://different.example/'}});
  render(<OrganizationProposalQueue/>);
  const review=await screen.findByRole('button',{name:'Esamina proposta'});
  expect(f.entry).not.toHaveBeenCalled();
  fireEvent.click(review);
  await screen.findByText(/La revisione di partenza non è più quella corrente/);
  expect((screen.getByRole('button',{name:'Approva'}) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole('button',{name:'Respingi'}) as HTMLButtonElement).disabled).toBe(false);
  expect(f.review).not.toHaveBeenCalled();
});
it('does not expose submissions if the server denies moderation access',async()=>{
  f.queue.mockRejectedValue(new Error('denied'));
  render(<OrganizationProposalQueue/>);
  await screen.findByText('Coda non disponibile.');
  expect(screen.queryByRole('button',{name:'Approva'})).toBeNull();
});
