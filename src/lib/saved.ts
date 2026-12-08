import { useSyncExternalStore } from 'react';
import { addSaved, fetchSaved, removeSaved, type SavedKind } from './api';
import { track } from './analytics';
import { loadFavorites, loadRouteBookmarks, saveFavorites, saveRouteBookmarks } from './venues';

/**
 * Saved routes and places, one snapshot shared by every heart and count.
 *
 * Signed in, they belong to the account (`saved_items`) and follow it across
 * devices. Signed out, they stay in this browser through the helpers in
 * `venues.ts`, as before. The first time someone signs in, what this browser
 * holds is merged into the account (deduplicated by the table's primary key)
 * and the local copy is cleared. If the account table cannot be reached the
 * store stays on the local copy and nothing is cleared, so a save is never lost.
 */
interface State {
  routes: Set<string>;
  places: Set<string>;
  entities: Set<string>;
  /** Set while an account is loaded and the table answered. */
  userId: string | null;
}

let state: State = { routes: loadRouteBookmarks(), places: loadFavorites(), entities: new Set(), userId: null };
const listeners = new Set<() => void>();
// Latest sign-in being resolved; a slow fetch for a stale session drops out.
let ticket = 0;

function set(next: State): void {
  state = next;
  for (const listener of listeners) listener();
}

/** Called by auth when the signed-in user changes (null = signed out). */
export async function syncSavedForUser(userId: string | null): Promise<void> {
  const mine = ++ticket;
  if (!userId) {
    set({ routes: loadRouteBookmarks(), places: loadFavorites(), entities: new Set(), userId: null });
    return;
  }
  // Never show a previous account's saved snapshot while another session loads.
  // Local anonymous bookmarks remain available if the new account is offline.
  set({ routes: loadRouteBookmarks(), places: loadFavorites(), entities: new Set(), userId: null });
  try {
    const remote = await fetchSaved();
    if (mine !== ticket) return;
    const localRoutes = loadRouteBookmarks();
    const localPlaces = loadFavorites();
    const missingRoutes = [...localRoutes].filter((slug) => !remote.routes.includes(slug));
    const missingPlaces = [...localPlaces].filter((slug) => !remote.places.includes(slug));
    await addSaved(userId, 'route', missingRoutes);
    if (mine !== ticket) return;
    await addSaved(userId, 'place', missingPlaces);
    if (mine !== ticket) return;
    saveRouteBookmarks(new Set());
    saveFavorites(new Set());
    set({
      routes: new Set([...remote.routes, ...missingRoutes]),
      places: new Set([...remote.places, ...missingPlaces]),
      entities: new Set(remote.entities??[]),
      userId,
    });
  } catch {
    // Table missing or offline: keep working from this browser's copy.
    if (mine === ticket) set({ ...state, userId: null });
  }
}

function toggle(kind: Exclude<SavedKind,'entity'>, slug: string): boolean {
  const key = kind === 'route' ? 'routes' : 'places';
  const next = new Set(state[key]);
  const saving = !next.has(slug);
  if (saving) next.add(slug);
  else next.delete(slug);
  const { userId } = state;
  set({ ...state, [key]: next });
  if (!userId) {
    if (kind === 'route') saveRouteBookmarks(next);
    else saveFavorites(next);
    return saving;
  }
  const sessionTicket = ticket;
  const write = saving ? addSaved(userId, kind, [slug]) : removeSaved(userId, kind, slug);
  write.catch(() => {
    // A failed request from a former session must never mutate another account.
    if (state.userId !== userId || sessionTicket !== ticket || state[key].has(slug) !== saving) return;
    // Put the heart back if the account refused it.
    const back = new Set(state[key]);
    if (saving) back.delete(slug);
    else back.add(slug);
    set({ ...state, [key]: back });
  });
  return saving;
}

export function toggleSavedRoute(slug: string): void {
  if (toggle('route', slug)) track('route_bookmarked', slug);
}

export function toggleSavedPlace(slug: string): void {
  toggle('place', slug);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Saved route slugs. The same Set object until something changes. */
export function useSavedRoutes(): Set<string> {
  return useSyncExternalStore(subscribe, () => state.routes);
}

/** Saved place slugs (venues and world summits). */
export function useSavedPlaces(): Set<string> {
  return useSyncExternalStore(subscribe, () => state.places);
}

export function useSavedEntities():Set<string>{
  return useSyncExternalStore(subscribe,()=>state.entities);
}
export function useSavedAccountId():string|null{
  return useSyncExternalStore(subscribe,()=>state.userId);
}
const pendingEntities=new Set<string>();
/** Same account store, same saved_items writer. No anonymous or second DB copy. */
export async function setSavedEntity(id:string,saving:boolean):Promise<void>{
  if(import.meta.env.VITE_CANONICAL_FAVORITES_ENABLED!=='true'||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id))throw Error('Preferito non disponibile');
  const userId=state.userId,mine=ticket;
  if(!userId)throw Error('Accedi e attendi il caricamento dei preferiti.');
  const key=userId+':'+id;
  if(pendingEntities.has(key))throw Error('Operazione in corso');
  if(state.entities.has(id)===saving)return;
  pendingEntities.add(key);
  try{
    if(saving)await addSaved(userId,'entity',[id]);else await removeSaved(userId,'entity',id);
    if(ticket!==mine||state.userId!==userId)return;
    const entities=new Set(state.entities);
    if(saving)entities.add(id);else entities.delete(id);
    set({...state,entities});
  }finally{pendingEntities.delete(key);}
}

/** Test hook: back to a fresh browser copy. */
export function resetSavedForTests(): void {
  ticket++;
  state = { routes: loadRouteBookmarks(), places: loadFavorites(), entities: new Set(), userId: null };
}
