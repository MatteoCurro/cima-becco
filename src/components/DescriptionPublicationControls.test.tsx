// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DescriptionPublicationControls } from './DescriptionPublicationControls';
const f = vi.hoisted(() => ({get:vi.fn(),set:vi.fn()}));
vi.mock('../lib/descriptionPublication',()=>({getDescriptionPublication:f.get,changeDescriptionPublication:f.set}));
afterEach(()=>{cleanup();vi.resetAllMocks();});
const target={kind:'gym' as const,atlas_id:'it-gym-900008',slug:'test',display_name:'Test',active:true};
const entry={kind:'gym' as const,atlas_id:target.atlas_id,revision_id:'v1',revision_no:1,content:{description:'Sola descrizione'},updated_at:'2026-01-02T00:00:00Z'};

it('publish and withdraw are distinct confirmed actions against current versions',async()=>{
  f.get.mockResolvedValue({publication_version:0,published_revision_id:null,published_revision_no:null});
  f.set.mockResolvedValueOnce({publication_version:1,published_revision_id:'v1',published_revision_no:1})
    .mockResolvedValueOnce({publication_version:2,published_revision_id:null,published_revision_no:null});
  render(<DescriptionPublicationControls target={target} entry={entry} dirty={false}/>);
  await screen.findByText(/Nessuna descrizione editoriale/);
  fireEvent.click(screen.getByRole('button',{name:/^Pubblica$/}));
  expect(f.set).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:'Conferma pubblicazione'}));
  await screen.findByText('Descrizione pubblicata.');
  expect(f.set).toHaveBeenLastCalledWith(target,'publish','v1',0);
  fireEvent.click(screen.getByRole('button',{name:/^Ritira$/}));
  expect(f.set).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button',{name:'Conferma ritiro'}));
  await screen.findByText(/Descrizione ritirata/);
  expect(f.set).toHaveBeenLastCalledWith(target,'withdraw','v1',1);
});

it('does not repoint a prepared confirmation when the draft changes', async()=>{
  f.get.mockResolvedValue({publication_version:0,published_revision_id:null,published_revision_no:null});
  const m=render(<DescriptionPublicationControls target={target} entry={entry} dirty={false}/>);
  await screen.findByText(/Nessuna descrizione editoriale/);
  fireEvent.click(screen.getByRole('button',{name:/^Pubblica$/}));
  m.rerender(<DescriptionPublicationControls target={target} entry={{...entry,revision_id:'v2',revision_no:2}} dirty={false}/>);
  expect((screen.getByRole('button',{name:'Conferma pubblicazione'}) as HTMLButtonElement).disabled).toBe(true);
  await waitFor(()=>expect(f.set).not.toHaveBeenCalled());
});

it('blocks competing editor operations during a publication and releases the shared busy state', async () => {
  f.get.mockResolvedValue({publication_version:0,published_revision_id:null,published_revision_no:null});
  let finish: (value: {publication_version:number;published_revision_id:string;published_revision_no:number})=>void = () => {};
  f.set.mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));
  const onBusyChange=vi.fn();
  const view=render(<DescriptionPublicationControls target={target} entry={entry} dirty={false} busy onBusyChange={onBusyChange}/>);
  await screen.findByText(/Nessuna descrizione editoriale/);
  expect((screen.getByRole('button',{name:'Pubblica'}) as HTMLButtonElement).disabled).toBe(true);
  view.rerender(<DescriptionPublicationControls target={target} entry={entry} dirty={false} onBusyChange={onBusyChange}/>);
  fireEvent.click(screen.getByRole('button',{name:'Pubblica'}));
  fireEvent.click(screen.getByRole('button',{name:'Conferma pubblicazione'}));
  expect(onBusyChange).toHaveBeenCalledWith(true);
  finish({publication_version:1,published_revision_id:'v1',published_revision_no:1});
  await screen.findByText('Descrizione pubblicata.');
  expect(onBusyChange).toHaveBeenLastCalledWith(false);
});
