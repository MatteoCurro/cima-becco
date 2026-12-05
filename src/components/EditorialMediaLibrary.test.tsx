import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { expect, test } from 'vitest';
import catalogue from '../../public/data/atlas/climbing-gyms-v1.json';
import { gymPhotoId, selectGymMedia } from '../lib/gymMedia.mjs';
import { buildEditorialMediaLibrary, type EditorialMediaGym, type EditorialMediaPresentation } from '../lib/editorialMedia';
import type {EditorialCoverAdapter,EditorialCoverSave} from '../lib/editorialMediaCover';
import { EditorialMediaLibrary } from './EditorialMediaLibrary';

test('reviewing the actual King Rock album reaches the next gym and does not invent an effective cover', () => {
  const gyms = catalogue.gyms as EditorialMediaGym[];
  const king = gyms.find(gym => gym.slug === 'king-rock-verona')!;
  const photos = selectGymMedia(king.media, king.slug, 'photo');
  const cover = gymPhotoId(photos[1], king.slug)!;
  const known: EditorialMediaPresentation = {status: 'ready', rows: new Map([[king.id, {
    cover_id: cover, ordered_ids: [], hidden_ids: [gymPhotoId(photos[0], king.slug)!],
  }]])};
  const gymHref = (gym: EditorialMediaGym) => '/palestre/' + gym.slug + '/';
  const props = {catalogue: gyms, initialGymId: king.id, localMediaBase: '/', gymHref};
  const view = render(<EditorialMediaLibrary {...props} presentation={known} />);
  const coverFilter = screen.getByRole<HTMLInputElement>('checkbox', {name: 'Solo copertine effettive'});
  const selector = screen.getByRole('combobox', {name:'Palestra'});
  expect(selector.closest('fieldset')?.getAttribute('aria-label')).toBe('Filtri media');
  expect(selector.closest('.cb-editorial-media__filters')?.parentElement?.tagName).toBe('FIELDSET');
  expect(screen.getAllByRole('img').every(img => img.getAttribute('loading') === 'lazy')).toBe(true);
  expect(screen.getByText('Nascosta dalla galleria', {selector: 'article span'})).toBeTruthy();
  fireEvent.click(coverFilter);
  const thumb = screen.getByRole('img');
  expect(thumb.getAttribute('src')).toBe(photos[1].url);
  const association = screen.getByText('Usata in 1 scheda');
  fireEvent.click(association);
  expect(within(association.closest('details')!).getByRole('link').getAttribute('href')).toBe(gymHref(king));

  view.rerender(<EditorialMediaLibrary {...props} presentation={{status:'unavailable'}} />);
  expect(coverFilter.disabled).toBe(true);
  expect(screen.queryByText('Copertina effettiva')).toBeNull();
  expect(screen.getByText('Copertine non verificabili ora. Le associazioni al catalogo restano visibili.')).toBeTruthy();

  view.rerender(<EditorialMediaLibrary {...props} presentation={known} />);
  fireEvent.click(coverFilter);
  const sequenceNext = screen.getByRole('button', {name: /^Successiva: /});
  expect(sequenceNext.textContent?.includes('Kletterhalle Eppan')).toBe(false);
  fireEvent.click(sequenceNext);
  expect(screen.getAllByRole('img').length > 0).toBe(true);
  fireEvent.click(screen.getByRole('button', {name: 'Precedente: King Rock'}));
  const eppan = gyms.find(gym => gym.id === 'it-gym-0140')!;
  fireEvent.change(screen.getByRole('combobox', {name:'Palestra'}), {target:{value:eppan.id}});
  expect(screen.getByText('Nessuna foto o logo approvato per questa palestra.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', {name: 'Precedente: King Rock'}));
  expect(screen.getAllByRole('img').length).toBe(photos.length + 1);
  fireEvent.change(screen.getByRole('combobox', {name:'Palestra'}), {target:{value:''}});
  expect(screen.getAllByRole('img')).toHaveLength(24);
  fireEvent.click(screen.getByRole('button', {name: 'Pagina successiva'}));
  expect(screen.getAllByRole('img')).toHaveLength(24);
  expect(screen.getByText(/^Pagina 2 di/)).toBeTruthy();

  const shared = {...photos[0], url: 'https://example.test/actual/shared.webp'};
  const variants = [
    {...king, media:[shared]},
    {...gyms[0], media:[{...shared, url: shared.url + '#different-fragment'}]},
    {...gyms[1], media:[{...shared, url: 'https://other.example.test/other/shared.webp'}]},
  ];
  const sharedAssets = buildEditorialMediaLibrary(variants, known).assets;
  expect(sharedAssets.map(asset => asset.placements.length).sort()).toEqual([1, 2]);
});

test('cover review saves only an approved choice with exact CAS, then advances only on a confirmed revision', async () => {
  const gyms = catalogue.gyms as EditorialMediaGym[];
  const king = gyms.find(gym => gym.slug === 'king-rock-verona')!;
  const photos = selectGymMedia(king.media,king.slug,'photo');
  const ids = photos.map(item=>gymPhotoId(item,king.slug)!);
  const loaded: string[] = [];
  const calls: EditorialCoverSave[] = [];
  const callbacks: string[] = [];
  const ordered = [ids[2],ids[0],ids[1]];
  const adapter: EditorialCoverAdapter = {
    load: async atlasId => {
      loaded.push(atlasId);
      return {inventory: ids, history: [{revision: String(6 + loaded.length), cover_id: ids[0],
        ordered_ids: ordered, hidden_ids: [ids[2]]}]};
    },
    save: async request => {
      calls.push(request);
      if (calls.length === 1) return {data:null,error:{code:'PT409'}};
      if (calls.length === 2) return {data:null,error:null}; // Not a positive acknowledgment.
      return {data:'10',error:null};
    },
  };
  render(<EditorialMediaLibrary catalogue={gyms} presentation={{status:'ready',rows:new Map()}}
    initialGymId={king.id} localMediaBase="/" gymHref={gym=>'/palestre/'+gym.slug+'/'}
    coverAdapter={adapter} onCoverSaved={(id,revision)=>callbacks.push(id+':'+revision)} />);
  expect(loaded).toEqual([]);
  const next = screen.getByRole('button',{name:/Successiva: Kletterhalle Sexten/});
  fireEvent.click(screen.getByRole('button',{name:'Cambia copertina'}));
  expect((next as HTMLButtonElement).disabled).toBe(true);
  const choice = screen.getByRole('region',{name:'Modifica copertina dell’album'});
  await within(choice).findByRole('group',{name:'Scegli una foto approvata e visibile'});
  const selected = choice.querySelector<HTMLInputElement>('input[value="'+ids[1]+'"]')!;
  expect(choice.querySelector('input[value="'+ids[2]+'"]')).toBeNull();
  fireEvent.click(selected);
  expect(within(choice).getByText('Anteprima, non ancora salvata')).toBeTruthy();
  expect(calls).toEqual([]);
  const save = within(choice).getByRole('button',{name:'Salva copertina e continua'});
  fireEvent.click(save);
  await within(choice).findByRole('alert');
  expect(screen.queryByText('Copertina salvata: King Rock.')).toBeNull();
  expect(selected.checked).toBe(true);
  expect(loaded).toEqual([king.id]);
  expect(calls[0]).toEqual({
    p_atlas_id:king.id, p_expected_revision:'7', p_cover_id:ids[1],
    p_ordered_ids:ordered, p_hidden_ids:[ids[2]], p_restore_revision:null,
  });
  fireEvent.click(within(choice).getByRole('button',{name:'Rileggi galleria'}));
  await waitFor(()=>expect((save as HTMLButtonElement).disabled).toBe(false));
  expect(choice.querySelector<HTMLInputElement>('input[value="'+ids[1]+'"]')?.checked).toBe(true);
  fireEvent.click(save);
  await within(choice).findByRole('alert');
  expect(within(choice).getByText('Anteprima, non ancora salvata')).toBeTruthy();
  expect(callbacks).toEqual([]);
  fireEvent.click(within(choice).getByRole('button',{name:'Rileggi galleria'}));
  await waitFor(()=>expect((save as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(save);
  await screen.findByText('Copertina salvata: King Rock.');
  expect(loaded).toEqual([king.id,king.id,king.id]);
  expect(calls.map(call=>call.p_expected_revision)).toEqual(['7','8','9']);
  expect(callbacks).toEqual([king.id+':10']);
  expect(screen.getByRole<HTMLOptionElement>('option',{name:/Kletterhalle Sexten/}).selected).toBe(true);
});

test('cover sequence opens the next album without requiring another edit click or saving a skipped choice', async () => {
  const full = catalogue.gyms as EditorialMediaGym[];
  const gym = full.find(item => item.slug === 'king-rock-verona')!;
  const selectedGyms = [gym,...full.filter(item => item.slug === 'kletterhalle-sexten-sesto')];
  expect(selectedGyms.length).toBe(2);
  const loaded:string[]=[];
  const save = async (_: EditorialCoverSave) => { throw Error('A skip must not save'); };
  const adapter:EditorialCoverAdapter={
    load:async id=>{
      loaded.push(id);
      const current=selectedGyms.find(item=>item.id===id)!;
      const inventory=selectGymMedia(current.media,current.slug,'photo').map(item=>gymPhotoId(item,current.slug)!);
      return {inventory,history:[]};
    },
    save,
  };
  render(<EditorialMediaLibrary catalogue={selectedGyms} reviewShortcut presentation={{status:'ready',rows:new Map()}}
    localMediaBase="/" gymHref={gym=>'/palestre/'+gym.slug+'/'} coverAdapter={adapter}/>);
  expect(loaded).toEqual([]);
  fireEvent.click(screen.getByRole('button',{name:'Inizia revisione copertine'}));
  await screen.findByRole('heading',{name:'Copertina: King Rock'});
  await waitFor(()=>expect(loaded).toEqual([gym.id]));
  fireEvent.click(screen.getByRole('button',{name:'Salta e continua'}));
  await screen.findByRole('heading',{name:'Copertina: Kletterhalle Sexten · Sport Sexten'});
  await waitFor(()=>expect(loaded).toEqual(selectedGyms.map(item=>item.id)));
  expect(screen.queryByRole('button',{name:'Salta e continua'})).toBeNull();
});
