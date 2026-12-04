import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, render,screen,fireEvent,within,waitFor } from '@testing-library/react';
import { OrganizationGalleryPanel } from './OrganizationGalleryPanel';
const rpc = vi.hoisted(() => vi.fn());
vi.mock('../lib/api', () => ({ SUPABASE_CONFIGURED:true, supabase:{ rpc } }));
const first = 'a.webp';
const second = 'b.webp';
const source = { kind:'photo', subjectVerified:true, reuseAllowed:true, license:'CC BY',
  licenseUrl:'https://example.test/license', source:'https://example.test/source', author:'Autore' };
const gym = { id:'it-gym-111', slug:'test-gym', media:[
  { ...source, url:'/media/gyms/test-gym/a.webp',caption:'Prima' },
  { ...source, url:'/media/gyms/test-gym/b.webp',caption:'Seconda' },
] };
const revision = { revision:'2', saved_at:'2026-01-03T11:00:00Z', cover_id:null, ordered_ids:[], hidden_ids:[] };
const previous = { ...revision, revision:'1', hidden_ids:[first] };
beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok:true,json:async()=>({gyms:[gym]}) }));
  rpc.mockImplementation((name: string) => name.endsWith('_get') ? { abortSignal:async()=>({
    error:null,data:{inventory:[first,second],history:[revision,previous]},
  }) } : Promise.resolve({error:null,data:'3'}));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); rpc.mockReset(); });

it('saves chosen order, hidden and cover IDs against the exact private revision', async () => {
  render(<OrganizationGalleryPanel atlasId={gym.id}/>);
  const b = (await screen.findAllByRole('listitem'))[1];
  fireEvent.click(within(b).getByRole('button',{name:'Sposta prima: Seconda'}));
  fireEvent.click(within(b).getByRole('button',{name:'Usa come copertina'}));
  const a = screen.getAllByRole('listitem')[1];
  fireEvent.click(within(a).getByRole('button',{name:'Nascondi dalla galleria'}));
  fireEvent.click(screen.getByRole('button',{name:'Salva presentazione'}));
  await screen.findByText('Presentazione salvata.');
  expect(rpc).toHaveBeenCalledWith('cima_gym_gallery_admin_save',{
    p_atlas_id:gym.id,p_expected_revision:'2',p_cover_id:second,p_ordered_ids:[second,first],
    p_hidden_ids:[first],p_restore_revision:null,
  });
});

it('confirms restore separately and never claims success when another editor saved first', async () => {
  rpc.mockImplementation((name: string) => name.endsWith('_get') ? { abortSignal:async()=>({
    error:null,data:{inventory:[first,second],history:[revision,previous]},
  }) } : Promise.resolve({error:{code:'PT409'}}));
  render(<OrganizationGalleryPanel atlasId={gym.id}/>);
  fireEvent.click(await screen.findByText('Versioni precedenti'));
  fireEvent.click(screen.getByRole('button',{name:'Seleziona questa versione'}));
  expect(rpc.mock.calls.every(([name])=>name.endsWith('_get'))).toBe(true);
  fireEvent.click(screen.getByRole('button',{name:'Conferma ripristino'}));
  await waitFor(()=>expect(screen.getByRole('alert').textContent).toContain('La galleria è cambiata'));
  expect(rpc.mock.calls.at(-1)?.[1]).toMatchObject({p_expected_revision:'2',p_restore_revision:'1'});
  expect(screen.queryByText('Versione ripristinata.')).toBeNull();
});


it('retains the losing cover, order and hidden selection after HTTP conflict', async () => {
  rpc.mockImplementation((name: string) => name.endsWith('_get') ? { abortSignal:async()=>({
    error:null,data:{inventory:[first,second],history:[revision,previous]},
  }) } : Promise.resolve({error:{code:'PT409'}}));
  render(<OrganizationGalleryPanel atlasId={gym.id}/>);
  const secondPhoto=(await screen.findAllByRole('listitem'))[1];
  fireEvent.click(within(secondPhoto).getByRole('button',{name:'Sposta prima: Seconda'}));
  fireEvent.click(within(secondPhoto).getByRole('button',{name:'Usa come copertina'}));
  const firstPhoto=screen.getAllByRole('listitem')[1];
  fireEvent.click(within(firstPhoto).getByRole('button',{name:'Nascondi dalla galleria'}));
  fireEvent.click(screen.getByRole('button',{name:'Salva presentazione'}));
  await screen.findByText(/La galleria è cambiata/);
  const items=screen.getAllByRole('listitem');
  expect(within(items[0]).getByRole('img',{name:'Seconda'})).toBeTruthy();
  expect(within(items[0]).getByRole('button',{name:'Copertina scelta'}).getAttribute('aria-pressed')).toBe('true');
  expect(within(items[1]).getByRole('button',{name:'Mostra di nuovo'})).toBeTruthy();
  expect(screen.queryByText('Presentazione salvata.')).toBeNull();
});
