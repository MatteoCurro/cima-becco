export type GymMedia = {
  kind: 'photo' | 'logo'; url: string; source: string; author: string; license: string;
  licenseUrl: string; caption?: string; changes?: string; subjectVerified: boolean; reuseAllowed: boolean;
};
export function gymMediaHttps(value: unknown): boolean;
export function isGymLocalMedia(value: unknown, slug: string): boolean;
export function validGymMedia(item: unknown, slug: string): item is GymMedia;
export function selectGymMedia(items: unknown, slug: string, kind: GymMedia['kind']): GymMedia[];
