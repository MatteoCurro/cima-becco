import { expect, it, vi } from 'vitest';
import { loadPublicFavoritePreview } from './publicFavoritePreview';
const mocks = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock('./routeTiles', () => ({ loadRouteBySlug: mocks.load }));
const route = { slug: 'fixture-route', source: 'curated', coordinates: [[11,46,100],[11.1,46.1,120]] };
it('returns only the existing public Atlas route geometry', async () => {
  mocks.load.mockResolvedValueOnce(route);
  expect(await loadPublicFavoritePreview('fixture-route')).toEqual(route);
});
it('does not expose local, held, rejected, mismatched or invalid routes', async () => {
  for (const candidate of [
    {...route, source:'local'}, {...route, source:'community'}, {...route, held:true},
    {...route, rejected:true}, {...route, slug:'other'}, {...route, coordinates:[[11,46],[200,46]]}, null,
  ]) {
    mocks.load.mockResolvedValueOnce(candidate);
    expect(await loadPublicFavoritePreview('fixture-route')).toBeNull();
  }
  expect(await loadPublicFavoritePreview('../secret')).toBeNull();
});
