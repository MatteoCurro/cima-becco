const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const assetName = /^[a-z0-9]+(?:-[a-z0-9]+)*\.(?:webp|jpe?g|png)$/;

export function gymMediaHttps(value) {
  if (typeof value !== 'string' || !/^https:\/\//.test(value) || /[\s\\]/.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !!url.hostname && !url.username && !url.password;
  } catch { return false; }
}

export function isGymLocalMedia(value, slug) {
  if (typeof value !== 'string' || typeof slug !== 'string' || !slugPattern.test(slug) || /[\s\\]/.test(value)) return false;
  const prefix = '/media/gyms/' + slug + '/';
  return value.startsWith(prefix) && assetName.test(value.slice(prefix.length));
}

export function validGymMedia(item, slug) {
  return !!item && ['photo', 'logo'].includes(item.kind) &&
    item.subjectVerified === true && item.reuseAllowed === true &&
    [item.author, item.license].every(s => typeof s === 'string' && s.trim().length > 0) &&
    (gymMediaHttps(item.url) || (isGymLocalMedia(item.url, slug) &&
      (item.kind === 'logo' ? item.url.endsWith('/logo.webp') : !item.url.endsWith('/logo.webp')))) &&
    (item.changes === undefined || (typeof item.changes === 'string' && item.changes.trim().length > 0 && item.changes.length <= 400)) &&
    gymMediaHttps(item.source) && gymMediaHttps(item.licenseUrl);
}

export function selectGymMedia(items, slug, kind) {
  const seen = new Set();
  return (Array.isArray(items) ? items : []).filter(item => {
    if (item?.kind !== kind || !validGymMedia(item, slug)) return false;
    const remote = item.url.startsWith('/') ? null : new URL(item.url);
    if (remote) remote.hash = '';
    const url = remote?.href ?? item.url;
    if (seen.has(url)) return false;
    seen.add(url);
    return true;
  });
}
