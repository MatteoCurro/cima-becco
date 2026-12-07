import { useEffect, useState } from 'react';
import { SUPABASE_CONFIGURED, supabase } from './api';
import type { GymPhotoPresentation } from './gymMedia.mjs';

export type GymGalleryRevision = GymPhotoPresentation & { revision: string; saved_at: string };
export type PublicGymGallery = GymPhotoPresentation & { atlas_id: string; revision: string };
const ALL = '*';
const TTL = 60_000;
const LIMIT = 500;
type AlbumMap = ReadonlyMap<string, PublicGymGallery>;
type AlbumRead = { rows: AlbumMap; at: number };
const cache = new Map<string, AlbumRead>();
const pending = new Map<string, Promise<AlbumMap>>();
const touched = new Map<string, number>();
let invalidation = 0;
const listeners = new Set<(gym: string) => void>();
const empty: AlbumMap = new Map();

function current(key: string) {
  const direct = cache.get(key);
  const index = cache.get(ALL);
  return key !== ALL && index && (!direct || index.at >= direct.at) && index.at >= (touched.get(key) ?? 0)
    ? index : direct;
}

async function fetchPresentation(key: string): Promise<AlbumMap> {
  const existing = current(key);
  if (existing && Date.now() - existing.at < TTL) return existing.rows;
  const active = pending.get(key);
  if (active) return active;
  const at = Date.now();
  const requestGeneration = invalidation;
  const task = (async () => {
    const response = await supabase.rpc('cima_gym_gallery_public', { p_atlas_id: key === ALL ? null : key })
      .abortSignal(AbortSignal.timeout(3500));
    if (requestGeneration !== invalidation) throw new Error('Lettura superata');
    if (response.error?.code === 'PGRST202') return empty; // Optional migration not yet installed.
    if (response.error || !Array.isArray(response.data) || response.data.length > LIMIT) throw new Error('Galleria non disponibile');
    const rows = new Map<string, PublicGymGallery>(response.data.map(row => [row.atlas_id, row]));
    cache.set(key, { rows, at });
    if (cache.size > LIMIT + 1) {
      for (const id of cache.keys()) if (id !== ALL && id !== key) { cache.delete(id); break; }
    }
    return rows;
  })();
  pending.set(key, task);
  try { return await task; }
  finally { if (pending.get(key) === task) pending.delete(key); }
}

export function invalidateGymGallery(atlasId: string) {
  invalidation++;
  touched.set(atlasId, Date.now());
  cache.delete(atlasId);
  cache.delete(ALL);
  pending.delete(atlasId);
  pending.delete(ALL);
  for (const listener of listeners) listener(atlasId);
}

export function useGymGalleryPresentation(key: string | undefined) {
  const [state, setState] = useState<{ key: string; rows: AlbumMap; loading: boolean; unavailable?: boolean }>();
  const [retryAttempt, setRetryAttempt] = useState(0);
  const retry = () => {
    setState(previous=>previous?.unavailable ? {...previous,loading:true} : previous);
    setRetryAttempt(attempt=>attempt+1);
  };
  useEffect(() => {
    if (!key || !SUPABASE_CONFIGURED) return;
    let open = true;
    const load = () => {
      const generation = invalidation;
      fetchPresentation(key).then(rows => {
        if (open && generation === invalidation) setState({ key, rows, loading: false });
      }).catch(() => {
        if (open && generation === invalidation) setState(previous => {
          const known = previous?.key === key && !previous.unavailable ? previous.rows : current(key)?.rows;
          return { key, rows: known ?? empty, loading: false, unavailable: !known };
        });
      });
    };
    const invalidate = (atlasId: string) => { if (key === ALL || key === atlasId) load(); };
    listeners.add(invalidate);
    window.addEventListener('focus', load);
    load();
    return () => { open = false; listeners.delete(invalidate); window.removeEventListener('focus', load); };
  }, [key,retryAttempt]);
  const cached = key ? current(key) : undefined;
  if (state && state.key === key) return { rows: state.rows, loading: state.loading, unavailable: !!state.unavailable, retry };
  return { rows: cached?.rows ?? empty, loading: !!(key && SUPABASE_CONFIGURED && !cached), unavailable: false, retry };
}
