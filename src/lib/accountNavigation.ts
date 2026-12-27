import { accountHref } from './accountRoute';

/** One set of account destinations. Keep legacy hashes and settings route intact. */
export const accountContentHref = {
  assignments: '#account/assegnazioni',
  contributions: '#account/contributi',
  social: '#account/amici',
  tracks: '#account/tracce',
  management: '#account/gestisci',
} as const;

export function accountContentView(hash: string) {
  return hash.startsWith(accountContentHref.management+'?') ? 'management' : hash.startsWith(accountContentHref.social) ? 'social' : hash===accountContentHref.tracks ? 'tracks' : hash === accountContentHref.assignments ? 'assignments'
    : hash === accountContentHref.contributions ? 'contributions' : 'overview';
}

export function accountNavigation(hash: string, contentEnabled = true) {
  const links = [
    { id: 'routes', href: accountHref.routes, label: 'Diario', current: hash === accountHref.routes || hash === '#uploads' },
    { id: 'stats', href: accountHref.stats(), label: 'Statistiche', current: hash === accountHref.stats() || hash === accountHref.stats('by-route') },
    { id: 'saved', href: accountHref.saved(), label: 'Salvati', current: hash === accountHref.saved() || hash === accountHref.saved('places') || hash===accountHref.saved('entities') },
    ...(contentEnabled ? [
      { id: 'contributions', href: accountContentHref.contributions, label: 'Proposte e contributi', current: hash === accountContentHref.contributions },
      { id: 'assignments', href: accountContentHref.assignments, label: 'Schede assegnate', current: hash === accountContentHref.assignments },
      { id: 'social', href: accountContentHref.social, label: 'Amici e messaggi', current: hash.startsWith(accountContentHref.social) },
      { id: 'tracks', href: accountContentHref.tracks, label: 'Tracce GPX', current: hash===accountContentHref.tracks },
    ] : []),
  ];
  return links;
}

/** The private profile has exactly three primary destinations. Old deep links remain valid. */
export function personalProfileNavigation(hash: string) {
  const links=accountNavigation(hash);
  const order=['routes','tracks','social','saved','contributions','assignments'];
  return links.filter(link=>order.includes(link.id)).sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id))
    .map(link=>({...link,label:link.id==='routes'?'Attività':link.id==='tracks'?'Tracce':link.id==='social'?'Messaggi':link.id==='contributions'?'Contributi':link.id==='assignments'?'Gestisci':link.label,
      current:link.current||(link.id==='routes'&&hash.startsWith('#account/stats'))||
        (link.id==='assignments'&&hash.startsWith(accountContentHref.management+'?'))}));
}

export function publicProfileHref(handle: string) {
  return /^[A-Za-z0-9_.-]{3,24}$/.test(handle)
    ? import.meta.env.BASE_URL + '#profilo/' + encodeURIComponent(handle) : null;
}
