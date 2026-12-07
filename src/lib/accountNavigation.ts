import { accountHref } from './accountRoute';

/** One set of account destinations. Keep legacy hashes and settings route intact. */
export const accountContentHref = {
  assignments: '#account/assegnazioni',
  contributions: '#account/contributi',
} as const;

export function accountContentView(hash: string) {
  return hash === accountContentHref.assignments ? 'assignments'
    : hash === accountContentHref.contributions ? 'contributions' : 'overview';
}

export function accountNavigation(hash: string, contentEnabled = true) {
  const links = [
    { id: 'routes', href: accountHref.routes, label: 'Diario', current: hash === accountHref.routes || hash === '#uploads' },
    { id: 'stats', href: accountHref.stats(), label: 'Statistiche', current: hash === accountHref.stats() || hash === accountHref.stats('by-route') },
    { id: 'saved', href: accountHref.saved(), label: 'Salvati', current: hash === accountHref.saved() || hash === accountHref.saved('places') },
    ...(contentEnabled ? [
      { id: 'contributions', href: accountContentHref.contributions, label: 'Proposte e contributi', current: hash === accountContentHref.contributions },
      { id: 'assignments', href: accountContentHref.assignments, label: 'Schede assegnate', current: hash === accountContentHref.assignments },
    ] : []),
  ];
  return links;
}

export function publicProfileHref(handle: string) {
  return /^[A-Za-z0-9_.-]{3,24}$/.test(handle)
    ? import.meta.env.BASE_URL + '#profilo/' + encodeURIComponent(handle) : null;
}
