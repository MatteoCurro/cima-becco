/** Optional, page-view-only GTM integration. The production flag defaults off. */
export const GTM_ID = 'GTM-5C2F7XKR';
export const STATISTICS_STORAGE_KEY = 'cimabecco:statistics-consent:v1';
export const STATISTICS_OPEN_EVENT = 'cb:statistics-open';
export const STATISTICS_CHANGED_EVENT = 'cb:statistics-changed';
const SCRIPT_ID = 'cb-statistics-tag-manager';
// Default GA names scoped to Cima Becco's verified stream; not configuration credentials.
const OWN_GA_COOKIES = new Set(['_ga', '_ga_LHCCP439WP']);
const GA_ID = 'G-LHCCP439WP';
const GA_DISABLE = 'ga-disable-' + GA_ID as 'ga-disable-G-LHCCP439WP';
const LIVE_HOSTS = new Set(['www.cimabecco.it', 'cimabecco.it']);
const PUBLIC_ATLAS = new Set([
  'catalogo','cai','palestre','ferrate','falesie','sentieri','rifugi','bivacchi',
  'comuni','paesi','cime','laghi','passi','trekking','fonti-e-crediti',
]);
type Choice = 'accepted' | 'declined';
const buildEnabled = import.meta.env.PROD && import.meta.env.VITE_CIMABECCO_GTM_ENABLED === 'true';

declare global {
  interface Window { dataLayer?: unknown[]; 'ga-disable-G-LHCCP439WP'?: boolean }
}

export function statisticsEnabled(location: Pick<Location,'hostname'|'protocol'|'port'> = window.location): boolean {
  return buildEnabled && location.protocol === 'https:' && location.port === '' && LIVE_HOSTS.has(location.hostname);
}

/** Never emit URLs with parameters, fragments, account/profile/community paths or free text. */
export function publicStatisticsLocation(location: Pick<Location,'hostname'|'protocol'|'port'|'pathname'|'search'|'hash'>) {
  if (location.protocol !== 'https:' || location.port || !LIVE_HOSTS.has(location.hostname) || location.search || location.hash) return null;
  if (location.pathname === '/') return { path: '/', url: `https://${location.hostname}/` };
  const match = /^\/([a-z-]+)(?:\/([a-z0-9]+(?:-[a-z0-9]+)*))?\/?$/.exec(location.pathname);
  if (!match || !PUBLIC_ATLAS.has(match[1]) || (match[2]?.length ?? 0) > 160) return null;
  const path = '/' + match.slice(1).filter(Boolean).join('/') + '/';
  return { path, url: `https://${location.hostname}${path}` };
}

const DENIED = {
  analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied',
} as const;
let mounted = false;
let choice: Choice | null = null;
let layer: unknown[] | null = null;
let started = false;
let ready = false;
let lastLocation: string | null = null;

function readStoredChoice(): Choice | null {
  try {
    const value = window.localStorage.getItem(STATISTICS_STORAGE_KEY);
    return value === 'accepted' || value === 'declined' ? value : null;
  } catch {
    return null;
  }
}

export function statisticsChoice(): Choice | null {
  return mounted ? choice : readStoredChoice();
}

function clearOwnAnalyticsCookies() {
  // Google Analytics cookie names only. Do not clear cookies or storage for Auth,
  // Supabase, Cloudflare, or other services. The container must use cookie_path=/.
  const scopes = ['', '; Domain=cimabecco.it', `; Domain=${window.location.hostname}`];
  try {
    const names = document.cookie.split(';').map(part => part.trim().split('=')[0])
      .filter(name => OWN_GA_COOKIES.has(name));
    for (const name of names) {
      for (const domain of scopes) {
        document.cookie = `${name}=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Secure${domain}`;
      }
    }
  } catch { /* browser blocks cookie access: still stop the runtime */ }
}

function stopOwnedTag() {
  window[GA_DISABLE] = true;
  lastLocation = null;
  document.getElementById(SCRIPT_ID)?.remove();
  layer = null;
  if (!started) return;
  // Removing a script does not dispose an executed GTM. Reload once after the
  // declined choice is recorded. Do not queue a denied update that could send a ping.
  window.location.reload();
}

export function updateStatisticsChoice(next: Choice) {
  if (!statisticsEnabled()) return;
  choice = next;
  try { window.localStorage.setItem(STATISTICS_STORAGE_KEY, next); }
  catch { /* non-persistent choice: a reload is denied again by default */ }
  window.dispatchEvent(new Event(STATISTICS_CHANGED_EVENT));
  if (next === 'declined') {
    // Cleanup only when declining/revoking this site's analytics, not on unrelated hosts.
    clearOwnAnalyticsCookies();
    stopOwnedTag();
  } else {
    trackPublicPage();
  }
}

// Google’s supported gtag shim passes an Arguments object through dataLayer.
function googleCommand(..._args: readonly unknown[]) {
  layer?.push(arguments);
}
function loadOwnedTag() {
  // Do not piggy-back on an externally initialized container.
  if (document.querySelector('script[src*="googletagmanager.com/"]') || window.dataLayer?.length) return false;
  layer = window.dataLayer ??= [];
  googleCommand('consent', 'default', DENIED);
  googleCommand('consent', 'update', { ...DENIED, analytics_storage: 'granted' });
  layer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
  const script = document.createElement('script');
  script.id = SCRIPT_ID;
  script.async = true;
  script.referrerPolicy = 'no-referrer';
  script.src = `https://www.googletagmanager.com/gtm.js?id=${GTM_ID}`;
  started = true;
  script.addEventListener('load', () => {
    if (!layer) return;
    ready = true;
    trackPublicPage(); // re-read the current URL after the async script load
  }, { once: true });
  document.head.appendChild(script);
  return true;
}

function trackPublicPage() {
  if (choice !== 'accepted') return;
  const location = publicStatisticsLocation(window.location);
  if (!location) {
    window[GA_DISABLE] = true;
    lastLocation = null;
    return;
  }
  window[GA_DISABLE] = false;
  if ((!started && !loadOwnedTag()) || !layer) {
    window[GA_DISABLE] = true;
    return;
  }
  if (!ready || lastLocation === location.url) return;
  lastLocation = location.url;
  // The GTM Google Tag itself must have send_page_view=false. No custom
  // trigger, secondary loader, auto-value referrer, or dynamic page title.
  googleCommand('event', 'page_view', {
    send_to: GA_ID,
    page_location: location.url,
    page_referrer: '',
    page_title: 'Cima Becco',
  });
}

export function initStatisticsConsent() {
  if (mounted || !statisticsEnabled()) return;
  mounted = true;
  window[GA_DISABLE] = true;
  choice = readStoredChoice();
  const notifyNavigation = () => queueMicrotask(trackPublicPage);
  window.addEventListener('popstate', notifyNavigation);
  window.addEventListener('hashchange', notifyNavigation);
  const syncSavedChoice = () => {
    const savedChoice = readStoredChoice();
    if (savedChoice === choice) return;
    choice = savedChoice;
    if (choice !== 'accepted') {
      clearOwnAnalyticsCookies();
      stopOwnedTag();
    }
    window.dispatchEvent(new Event(STATISTICS_CHANGED_EVENT));
    if (choice === 'accepted') trackPublicPage();
  };
  window.addEventListener('storage', (event) => {
    if (event.key === STATISTICS_STORAGE_KEY || event.key === null) syncSavedChoice();
  });
  // A page in the back/forward cache may have missed revocation in another tab.
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) syncSavedChoice();
  });
  for (const name of ['pushState','replaceState'] as const) {
    const original = window.history[name];
    window.history[name] = function (this: History, ...args: Parameters<History[typeof name]>) {
      original.apply(this, args);
      notifyNavigation();
    };
  }
  window.addEventListener('storage', (event) => {
    if (event.key !== STATISTICS_STORAGE_KEY && event.key !== null) return;
    const next = readStoredChoice();
    if (next === choice) return;
    choice = next;
    window.dispatchEvent(new Event(STATISTICS_CHANGED_EVENT));
    if (next === 'accepted') trackPublicPage();
    else {
      clearOwnAnalyticsCookies();
      stopOwnedTag();
    }
  });
  trackPublicPage();
}
