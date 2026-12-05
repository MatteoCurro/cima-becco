import {gymPhotoId, selectGymMedia, type GymMedia, type GymPhotoPresentation} from './gymMedia.mjs';
import type {EditorialMediaGym} from './editorialMedia';

export type EditorialCoverRevision = GymPhotoPresentation & {revision: string};
export type EditorialCoverSnapshot = {
  inventory: readonly string[];
  history: readonly EditorialCoverRevision[];
};
export type EditorialCoverSave = {
  p_atlas_id: string;
  p_expected_revision: string | null;
  p_cover_id: string;
  p_ordered_ids: string[];
  p_hidden_ids: string[];
  p_restore_revision: null;
};
export type EditorialCoverAdapter = {
  load: (atlasId: string, signal: AbortSignal) => Promise<EditorialCoverSnapshot>;
  // Same result as the existing gallery save RPC. Never synthesize a revision on ambiguous failure.
  save: (request: EditorialCoverSave) => Promise<{data: string | null; error: {code?: string} | null}>;
};
const REVISION = /^[1-9][0-9]{0,18}$/;
export function isEditorialCoverRevision(value: unknown): value is string {
  return typeof value === 'string' && REVISION.test(value);
}

const stringList = (value: unknown): value is readonly string[] =>
  Array.isArray(value) && value.every(id => typeof id === 'string') && new Set(value).size === value.length;

export function makeEditorialCoverReview(gym: EditorialMediaGym, snapshot: EditorialCoverSnapshot) {
  if (!snapshot || !stringList(snapshot.inventory) || !Array.isArray(snapshot.history))
    throw Error('Inventario foto non verificabile.');
  const current: EditorialCoverRevision | undefined = snapshot.history[0];
  if (snapshot.history.length && (!current || !isEditorialCoverRevision(current.revision) || !stringList(current.ordered_ids) ||
      !stringList(current.hidden_ids) || current.cover_id !== null && typeof current.cover_id !== 'string'))
    throw Error('Versione della galleria non verificabile.');
  const inventory = new Set(snapshot.inventory);
  const photos = new Map<string,GymMedia>();
  for (const media of selectGymMedia(gym.media,gym.slug,'photo')) {
    const id = gymPhotoId(media,gym.slug);
    if (id && inventory.has(id)) photos.set(id,media);
  }
  if (photos.size !== inventory.size) throw Error('Inventario in aggiornamento.');
  const staysActive = (id: string) => inventory.has(id);
  const hidden = (current?.hidden_ids ?? []).filter(staysActive);
  const order = (current?.ordered_ids ?? []).filter(staysActive);
  const choices = [...photos].filter(([id]) => !hidden.includes(id));
  const eligible = (id: string) => choices.some(([candidate]) => candidate === id);
  const primary = current?.cover_id && eligible(current.cover_id) ? current.cover_id
    : order.find(eligible) ?? choices[0]?.[0];
  return {choices, photos: [...photos], hidden, primary,
    request(coverId: string, visibility?: ReadonlySet<string>): EditorialCoverSave | null {
    if (visibility && [...visibility].some(id => !inventory.has(id))) return null;
    const requestedHidden = visibility ? [...photos.keys()].filter(id => visibility.has(id)) : hidden;
    const hiddenChanged = requestedHidden.length !== hidden.length || requestedHidden.some(id => !hidden.includes(id));
    if (!inventory.has(coverId) || requestedHidden.includes(coverId) ||
        (coverId === primary && !hiddenChanged)) return null;
    return {
      p_atlas_id: gym.id,
      p_expected_revision: current?.revision ?? null,
      p_cover_id: coverId,
      p_ordered_ids: [...order],
      p_hidden_ids: [...requestedHidden],
      p_restore_revision: null,
    };
  }};
}
