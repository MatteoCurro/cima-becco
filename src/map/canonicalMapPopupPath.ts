/** Map popup callbacks supply canonical local dossier paths, never navigation intents. */
export function canonicalMapPopupPath(href: string | null | undefined): string | null {
  if (!href?.startsWith('/') || href.startsWith('//')) return null;
  let decoded: string;
  try { decoded = decodeURIComponent(href); } catch { return null; }
  if (/[\\%?#:\s\u0000-\u001f\u007f]/u.test(decoded) || decoded.includes('//')) return null;
  const segments = decoded.split('/');
  if (segments.length !== href.split('/').length || segments.some(part => part === '.' || part === '..')) return null;
  return href;
}
