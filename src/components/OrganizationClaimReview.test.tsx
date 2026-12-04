import { afterEach,beforeEach,expect,it,vi } from 'vitest';
import { cleanup,render,screen,fireEvent,within,waitFor } from '@testing-library/react';
import { OrganizationClaimReview } from './OrganizationClaimReview';

const f = vi.hoisted(()=>({ rpc:vi.fn(),from:vi.fn(),eq:vi.fn(),select:vi.fn(),row:vi.fn() }));
vi.mock('../lib/api',()=>({supabase:{from:f.from,rpc:f.rpc}}));
const gym = { kind:'gym' as const,atlas_id:'it-gym-111',display_name:'Palestra prova',slug:'palestra-prova',active:true };
const cai = { kind:'cai' as const,atlas_id:'org:cai:sezione:1234',display_name:'CAI prova',slug:'cai-prova',active:true };
const evidence = { id:'claim-fixture',created_at:'2026-01-02T12:00:00Z',evidence_note:'Nota riservata di prova.' };
beforeEach(()=>{
  const chain = {select:f.select,eq:f.eq,order:vi.fn(),limit:vi.fn(),abortSignal:f.row};
  f.from.mockReturnValue(chain);f.select.mockReturnValue(chain);f.eq.mockReturnValue(chain);
  chain.order.mockReturnValue(chain);chain.limit.mockReturnValue(chain);
  f.row.mockResolvedValue({error:null,data:[evidence]});
});
afterEach(()=>{cleanup();vi.resetAllMocks();});

it('limits the read to pending requests for the selected gym and approves only the chosen claim',async()=>{
  f.rpc.mockResolvedValue({error:null,data:{id:evidence.id,status:'approved'}});
  render(<OrganizationClaimReview target={gym}/>);
  await screen.findByText(evidence.evidence_note);
  expect(f.from).toHaveBeenCalledWith('cima_org_claims');
  expect(f.select).toHaveBeenCalledWith('id,created_at,evidence_note');
  expect(f.eq.mock.calls).toEqual([['kind','gym'],['atlas_id',gym.atlas_id],['status','requested']]);
  fireEvent.click(screen.getByRole('button',{name:'Esamina richiesta'}));
  fireEvent.change(screen.getByLabelText('Motivo della decisione'),{target:{value:' Evidenza verificata. '}});
  fireEvent.click(screen.getByRole('button',{name:'Conferma esito'}));
  await screen.findByText('Richiesta approvata.');
  expect(f.rpc).toHaveBeenCalledWith('cima_org_review_claim',{
    p_claim_id:evidence.id,p_decision:'approved',p_role:'editor',p_review_note:'Evidenza verificata.',
  });
});

it('reports refusal without a replacement RPC if the CAI target already has a manager',async()=>{
  f.rpc.mockResolvedValue({error:{code:'22023',message:'active manager; use explicit reassignment'},data:null});
  render(<OrganizationClaimReview target={cai}/>);
  fireEvent.click(await screen.findByRole('button',{name:'Esamina richiesta'}));
  fireEvent.change(screen.getByLabelText('Ruolo da assegnare'),{target:{value:'manager'}});
  fireEvent.change(screen.getByLabelText('Motivo della decisione'),{target:{value:'Revisione della richiesta.'}});
  fireEvent.click(screen.getByRole('button',{name:'Conferma esito'}));
  await screen.findByText('Questa scheda ha già un responsabile. L’approvazione non lo ha sostituito.');
  expect(f.eq).toHaveBeenCalledWith('atlas_id',cai.atlas_id);
  expect(f.rpc.mock.calls.map(([name])=>name)).toEqual(['cima_org_review_claim']);
});

it('verifies exactly one explicit address and assigns only editor after confirmation',async()=>{
  const address='utente@example.test';
  f.rpc.mockImplementation(async (name:string)=>name==='cima_org_lookup_account'
    ? {error:null,data:[{user_id:'fixture-user',email:address}]}
    : {error:null,data:{role:'editor'}});
  render(<OrganizationClaimReview target={gym}/>);
  const assignment=within(screen.getByRole('region',{name:'Assegnazione diretta'}));
  fireEvent.change(assignment.getByRole('textbox',{name:'Email esatta di un account già verificato'}),{target:{value:address}});
  fireEvent.click(assignment.getByRole('button',{name:'Verifica account'}));
  await screen.findByText('Account verificato.');
  fireEvent.change(assignment.getByLabelText('Motivo dell’assegnazione'),{target:{value:'Supporto editoriale.'}});
  const button=assignment.getByRole('button',{name:'Assegna come redattore'}) as HTMLButtonElement;
  expect(button.disabled).toBe(true);
  expect(screen.queryByText(address)).toBeNull();
  expect(screen.queryByText('fixture-user')).toBeNull();
  fireEvent.click(assignment.getByRole('checkbox'));
  fireEvent.click(button);
  await screen.findByText('Ruolo di redattore assegnato.');
  expect(f.rpc.mock.calls).toEqual([
    ['cima_org_lookup_account',{p_email:address}],
    ['cima_org_assign',{p_kind:'gym',p_atlas_id:gym.atlas_id,p_user_id:'fixture-user',p_role:'editor',p_reason:'Supporto editoriale.'}],
  ]);
  expect((assignment.getByRole('textbox',{name:'Email esatta di un account già verificato'}) as HTMLInputElement).value).toBe('');
});

it('rejects ambiguous matches, does not render returned identities, and does not read inactive organizations',async()=>{
  f.rpc.mockResolvedValue({error:null,data:[{user_id:'a',email:'utente@example.test'},{user_id:'b',email:'utente@example.test'}]});
  const {rerender}=render(<OrganizationClaimReview target={{...gym,active:false}}/>);
  expect(f.from).not.toHaveBeenCalled();
  rerender(<OrganizationClaimReview target={gym}/>);
  fireEvent.change(screen.getByRole('textbox',{name:'Email esatta di un account già verificato'}),{target:{value:'utente@example.test'}});
  fireEvent.click(screen.getByRole('button',{name:'Verifica account'}));
  await screen.findByText('Nessuna corrispondenza univoca con un account verificato.');
  expect(screen.queryByRole('button',{name:'Assegna come redattore'})).toBeNull();
  await waitFor(()=>expect(f.rpc).toHaveBeenCalledTimes(1));
});
