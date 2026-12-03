// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { OrganizationAdminPage } from './OrganizationAdminPage';
const f = vi.hoisted(()=>({user:null as null | {id:string}, admin:vi.fn(), queues:vi.fn()}));
vi.mock('../lib/auth',()=>({useAuthUser:()=>f.user}));
vi.mock('../lib/communityAccess',()=>({COMMUNITY_ACCOUNTS_READY:true}));
vi.mock('./AuthModal',()=>({AuthModal:()=>null}));
vi.mock('../lib/organizationClaims',()=>({isOrganizationAdmin:f.admin,adminQueues:f.queues,targetKey:()=>'',roleLabel:{}}));
afterEach(()=>{cleanup();f.user=null;vi.resetAllMocks();});
it('does not request private data for guests',()=>{
  render(<OrganizationAdminPage />);
  expect(screen.getByRole('button',{name:'Accedi'})).toBeTruthy();
  expect(f.admin).not.toHaveBeenCalled();expect(f.queues).not.toHaveBeenCalled();
});
it('does not request private data for a signed-in non-admin',async()=>{
  f.user={id:'regular'};f.admin.mockResolvedValue(false);
  render(<OrganizationAdminPage />);
  await screen.findByText('Accesso riservato agli amministratori.');
  expect(f.queues).not.toHaveBeenCalled();
});
it('fails closed if permission verification fails',async()=>{
  f.user={id:'regular'};f.admin.mockRejectedValue(new Error('unavailable'));
  render(<OrganizationAdminPage />);
  await screen.findByText(/Nessun dato amministrativo/);
  expect(f.queues).not.toHaveBeenCalled();
});
it('loads the queues only after server confirmation and clears on logout',async()=>{
  f.user={id:'verified'};f.admin.mockResolvedValue(true);f.queues.mockResolvedValue({claims:[],targets:[],assignments:[]});
  const {rerender}=render(<OrganizationAdminPage />);
  await screen.findByRole('heading',{name:'Richieste in verifica'});
  expect(f.queues).toHaveBeenCalledTimes(1);
  f.user=null;rerender(<OrganizationAdminPage />);
  expect(screen.queryByRole('heading',{name:'Richieste in verifica'})).toBeNull();
});
