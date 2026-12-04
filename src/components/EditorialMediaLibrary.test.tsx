import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, test } from 'vitest';
import catalogue from '../../public/data/atlas/climbing-gyms-v1.json';
import { gymPhotoId, selectGymMedia } from '../lib/gymMedia.mjs';
import { buildEditorialMediaLibrary, type EditorialMediaGym, type EditorialMediaPresentation } from '../lib/editorialMedia';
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
