import { useEffect } from 'react';

// Keep the richer title of a server-rendered canonical page after hydration.
// On SPA-only details (hash navigation), use the currently selected subject.
const DEFAULT_TITLE = typeof document === 'undefined' ? '' : document.title;
function initialCanonicalPath(): string {
  if (typeof document === 'undefined') return '';
  const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href;
  if (!canonical) return '';
  try { return new URL(canonical).pathname; } catch { return ''; }
}
const INITIAL_PATH = initialCanonicalPath();
const ATLAS_SECTIONS = new Set(['', '#', '#map', '#routes', '#rifugi', '#bivacchi', '#browse']);

export function pageTitle(label: string): string {
  if (/^(?:cima becco|hill\s*gpx)$/iu.test(label.trim())) return 'Cima Becco';
  const subject = label.trim().replace(/\s*(?:[·|–—-]\s*)?(?:hill\s*gpx|cima\s+becco)$/iu, '').trim();
  return subject ? subject + ' · Cima Becco' : 'Cima Becco';
}

export function browserPageTitle(label: string, initialTitle: string, path: string, initialPath: string, hash: string): string {
  const isOriginal = path === initialPath && (initialPath === '/' ? ATLAS_SECTIONS.has(hash) : !hash);
  return isOriginal && /cima becco/iu.test(initialTitle) && !/hill\s*gpx/iu.test(initialTitle)
    ? initialTitle : pageTitle(label);
}

export function usePageTitle(label: string | null): void {
  useEffect(() => {
    if (!label) return;
    document.title = browserPageTitle(label, DEFAULT_TITLE, location.pathname, INITIAL_PATH, location.hash);
    return () => {
      document.title = DEFAULT_TITLE;
    };
  }, [label]);
}
