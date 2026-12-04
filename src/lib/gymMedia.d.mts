export type GymMedia = {
  kind: 'photo' | 'logo'; url: string; source: string; author: string; license: string;
  licenseUrl: string; caption?: string; changes?: string; subjectVerified: boolean; reuseAllowed: boolean;
};
export function gymMediaHttps(value: unknown): boolean;
export function isGymLocalMedia(value: unknown, slug: string): boolean;
export function validGymMedia(item: unknown, slug: string): item is GymMedia;
export function selectGymMedia(items: unknown, slug: string, kind: GymMedia['kind']): GymMedia[];
export type GymPhotoPresentation = { cover_id: string | null; ordered_ids: string[]; hidden_ids: string[] };
export function gymPhotoId(item: GymMedia, slug: string): string | null;
export function selectPresentedGymPhotos(items: unknown, slug: string, presentation?: GymPhotoPresentation): GymMedia[];
