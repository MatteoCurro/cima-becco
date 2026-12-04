import { gymPhotoId, selectGymMedia, selectPresentedGymPhotos, type GymMedia, type GymPhotoPresentation } from './gymMedia.mjs';

export const EDITORIAL_MEDIA_PAGE_SIZE = 24;
export type EditorialMediaGym = { id: string; slug: string; name: string; city: string; media: readonly GymMedia[] };
export type EditorialMediaPresentation =
  | { status: 'ready'; rows: ReadonlyMap<string, GymPhotoPresentation> }
  | { status: 'loading' | 'unavailable' };
export type EditorialMediaPlacement = {
  gym: EditorialMediaGym;
  media: GymMedia;
  position: 'cover' | 'gallery' | 'hidden' | 'unknown' | 'logo';
};
export type EditorialMediaAsset = { id: string; kind: GymMedia['kind']; url: string; placements: EditorialMediaPlacement[] };

const collator = new Intl.Collator('it', { sensitivity: 'base', numeric: true });
export const foldEditorialMediaText = (value: string) => value.normalize('NFD')
  .replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('it-IT').trim();

function assetUrl(media: GymMedia): string {
  if (media.url.startsWith('/')) return media.url;
  const url = new URL(media.url);
  // A fragment does not change the fetched resource. Keep host/path/query; never match by name or by source page.
  url.hash = '';
  return url.href;
}

export function buildEditorialMediaLibrary(
  catalogue: readonly EditorialMediaGym[], presentation: EditorialMediaPresentation,
) {
  const gyms = [...catalogue].sort((a, b) => collator.compare(a.name, b.name) ||
    collator.compare(a.city, b.city) || a.id.localeCompare(b.id));
  const assets = new Map<string, EditorialMediaAsset>();
  for (const gym of gyms) {
    const photos = selectGymMedia(gym.media, gym.slug, 'photo');
    const logos = selectGymMedia(gym.media, gym.slug, 'logo');
    const visible = presentation.status === 'ready'
      ? selectPresentedGymPhotos(gym.media, gym.slug, presentation.rows.get(gym.id)) : null;
    const visibleUrls = new Set(visible?.map(assetUrl));
    const coverUrl = visible?.[0] ? assetUrl(visible[0]) : undefined;
    for (const media of [...photos, ...logos]) {
      const url = assetUrl(media);
      const id = media.kind + ':' + url;
      let asset = assets.get(id);
      if (!asset) {
        asset = { id, kind: media.kind, url, placements: [] };
        assets.set(id, asset);
      }
      const position = media.kind === 'logo' ? 'logo' : !visible ? 'unknown' : url === coverUrl ? 'cover'
        : visibleUrls.has(url) ? 'gallery' : 'hidden';
      asset.placements.push({ gym, media, position });
    }
  }
  return { gyms, assets: Array.from(assets.values()) };
}

export type EditorialMediaFilters = {
  gymId: string; kind: '' | GymMedia['kind']; coverOnly: boolean; query: string;
};

export function editorialMediaPlacementFilter(filters: EditorialMediaFilters) {
  const query = foldEditorialMediaText(filters.query);
  return (asset: EditorialMediaAsset, placement: EditorialMediaPlacement) =>
    (!filters.kind || filters.kind === asset.kind) &&
    (!filters.gymId || filters.gymId === placement.gym.id) &&
    (!filters.coverOnly || placement.position === 'cover') &&
    (!query || foldEditorialMediaText(
      [placement.gym.name, placement.gym.city, placement.media.caption ?? '', asset.url].join(' '),
    ).includes(query));
}

export function editorialMediaPlacementId(placement: EditorialMediaPlacement) {
  return placement.gym.id + ':' + (gymPhotoId(placement.media, placement.gym.slug) ?? assetUrl(placement.media));
}
