import {editorialAdminHref} from './editorialNavigation';
export const EDITORIAL_MEDIA_ENABLED = import.meta.env.VITE_EDITORIAL_MEDIA_ENABLED === 'true';

export function editorialMediaHref() { return editorialAdminHref() + '?vista=media'; }

export function isEditorialMediaView(search: string) {
  const params = new URLSearchParams(search);
  return params.size === 1 && params.get('vista') === 'media';
}
