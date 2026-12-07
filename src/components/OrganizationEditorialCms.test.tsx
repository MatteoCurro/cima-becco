// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render,screen,fireEvent,waitFor } from '@testing-library/react';
import { OrganizationEditorialCms } from './OrganizationEditorialCms';
const f=vi.hoisted(()=>({targets:vi.fn(),entry:vi.fn(),history:vi.fn(),save:vi.fn(),restore:vi.fn()}));
vi.mock('../lib/editorialCms',async importOriginal=>{
  const actual=await importOriginal<typeof import('../lib/editorialCms')>();
  return {...actual,pageTargets:f.targets,getEntry:f.entry,listRevisions:f.history,saveRevision:f.save,restoreRevision:f.restore};
});
afterEach(()=>{window.history.replaceState(null,'','/');cleanup();vi.resetAllMocks();});
const target={kind:'cai',atlas_id:'org:cai:sezione:1234',display_name:'CAI esempio',slug:'cai-esempio',active:true};
const recent={kind:'cai',atlas_id:target.atlas_id,revision_id:'v2',revision_no:2,content:{description:'Nuova descrizione'},updated_at:'2026-01-03T11:00:00Z'};
const past={id:'v1',revision_no:1,parent_revision_id:null,restored_from_id:null,content:{description:'Prima descrizione'},created_at:'2026-01-02T11:00:00Z'};
it('requires explicit restore confirmation from a real catalog row and retains history',async()=>{
  f.targets.mockResolvedValue([target]);f.entry.mockResolvedValue(recent);f.history.mockResolvedValue([past]);
  f.restore.mockResolvedValue({...recent,revision_id:'v3',revision_no:3,content:past.content});
  render(<OrganizationEditorialCms />);
  fireEvent.click(await screen.findByRole('button',{name:'CAI esempio'}));
  await screen.findByDisplayValue('Nuova descrizione');
  expect(screen.queryByRole('button',{name:/Revisione 1/})).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Cronologia'}));
  fireEvent.click(await screen.findByRole('button',{name:/Revisione 1/}));
  await screen.findByText('Prima descrizione');
  const restore=screen.getByRole('button',{name:'Ripristina questa revisione'}) as HTMLButtonElement;
  expect(restore.disabled).toBe(true);
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(restore);
  await screen.findByText('Ripristinata come nuova revisione.');
  expect(f.restore).toHaveBeenCalledWith(target,'v2','v1');
  expect(screen.getByRole('button',{name:/Revisione 1/})).toBeTruthy();
});
it('does not expose editor controls if CMS refuses access',async()=>{
  f.targets.mockResolvedValue([target]);f.entry.mockRejectedValue(new Error('403'));f.history.mockResolvedValue([]);
  render(<OrganizationEditorialCms />);
  fireEvent.click(await screen.findByRole('button',{name:'CAI esempio'}));
  await screen.findByText(/Impossibile aprire l’editor/);
  expect(screen.queryByRole('button',{name:'Salva nuova revisione'})).toBeNull();
  await waitFor(()=>expect(f.save).not.toHaveBeenCalled());
});

it('preserves an unsaved description when changing sections and keeps CAI away from gym photo controls',async()=>{
  f.targets.mockResolvedValue([target]);f.entry.mockResolvedValue(recent);f.history.mockResolvedValue([past]);
  render(<OrganizationEditorialCms workspaceNav/>);
  fireEvent.click(await screen.findByRole('button',{name:'CAI esempio'}));
  const description=await screen.findByRole('textbox',{name:'Descrizione'});
  fireEvent.change(description,{target:{value:'Da salvare'}});
  fireEvent.click(screen.getByRole('button',{name:'Cronologia'}));
  expect(screen.queryByRole('textbox',{name:'Descrizione'})).toBeNull();
  expect(screen.queryByRole('button',{name:'Foto'})).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Descrizione'}));
  expect((screen.getByRole('textbox',{name:'Descrizione'}) as HTMLTextAreaElement).value).toBe('Da salvare');
  expect(f.save).not.toHaveBeenCalled();
});

it('discards unsaved edits without any write and restores the server version', async () => {
  f.targets.mockResolvedValue([target]); f.entry.mockResolvedValue(recent); f.history.mockResolvedValue([past]);
  render(<OrganizationEditorialCms />);
  fireEvent.click(await screen.findByRole('button', { name: 'CAI esempio' }));
  const description = await screen.findByDisplayValue('Nuova descrizione') as HTMLTextAreaElement;
  fireEvent.change(description, { target: { value: 'Modifica locale' } });
  fireEvent.click(screen.getByRole('button', { name: 'Scarta modifiche locali' }));
  expect(description.value).toBe('Nuova descrizione');
  expect(f.save).not.toHaveBeenCalled();
  expect(f.restore).not.toHaveBeenCalled();
});

it('keeps unsaved text on a failed write and retries using the same expected revision', async () => {
  f.targets.mockResolvedValue([target]); f.entry.mockResolvedValue(recent); f.history.mockResolvedValue([past]);
  f.save.mockRejectedValueOnce(new Error('Esito non confermato'));
  f.save.mockResolvedValueOnce({ ...recent, revision_id: 'v3', revision_no: 3, content: { description: 'Modifica locale' } });
  render(<OrganizationEditorialCms />);
  fireEvent.click(await screen.findByRole('button', { name: 'CAI esempio' }));
  const description = await screen.findByDisplayValue('Nuova descrizione') as HTMLTextAreaElement;
  fireEvent.change(description, { target: { value: 'Modifica locale' } });
  fireEvent.click(screen.getByRole('button', { name: 'Salva nuova revisione' }));
  await screen.findByText('Esito non confermato');
  expect(description.value).toBe('Modifica locale');
  fireEvent.click(screen.getByRole('button', { name: 'Salva nuova revisione' }));
  await screen.findByText('Revisione salvata nel CMS.');
  expect(f.save).toHaveBeenNthCalledWith(1, target, 'v2', { description: 'Modifica locale' });
  expect(f.save).toHaveBeenNthCalledWith(2, target, 'v2', { description: 'Modifica locale' });
});

it('retries failed initial loading without enabling editor controls before server access', async () => {
  f.targets.mockResolvedValue([target]); f.entry.mockRejectedValueOnce(new Error('403')).mockResolvedValueOnce(recent);
  f.history.mockResolvedValue([past]);
  render(<OrganizationEditorialCms />);
  fireEvent.click(await screen.findByRole('button', { name: 'CAI esempio' }));
  await screen.findByText(/Impossibile aprire l’editor/);
  expect(screen.queryByRole('textbox', { name: 'Descrizione' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Riprova' }));
  await screen.findByDisplayValue('Nuova descrizione');
  expect(f.save).not.toHaveBeenCalled();
});

it('keeps the authoritative entry loaded once while editing and switching panels', async () => {
  // A local edit must not reload the authoritative entry/history or reset the draft.
  f.targets.mockResolvedValue([target]); f.entry.mockResolvedValue(recent); f.history.mockResolvedValue([past]);
  render(<OrganizationEditorialCms workspaceNav />);
  fireEvent.click(await screen.findByRole('button', { name: 'CAI esempio' }));
  const description = await screen.findByDisplayValue('Nuova descrizione') as HTMLTextAreaElement;
  fireEvent.change(description, { target: { value: 'Bozza stabile' } });
  fireEvent.click(screen.getByRole('button', { name: 'Cronologia' }));
  fireEvent.click(screen.getByRole('button', { name: 'Descrizione' }));
  expect(description.value).toBe('Bozza stabile');
  expect(f.entry).toHaveBeenCalledTimes(1);
  expect(f.history).toHaveBeenCalledTimes(1);
});
