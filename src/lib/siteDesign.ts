/** One authoritative theme selection, independent of routing and CSS. */
export type SiteDesign = 'classic' | 'terra' | 'cimabecco-v1';
export const DESIGN_STORAGE_KEY = 'cimabecco:design:rollout-v1';

export function isSiteDesign(value: string | null | undefined): value is SiteDesign {
  return value === 'classic' || value === 'terra' || value === 'cimabecco-v1';
}
type DesignStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function resolveSiteDesign({
  search, storage, v1Default, terraDefault,
}: {
  search: string;
  storage: DesignStorage | undefined;
  v1Default: boolean;
  terraDefault: boolean;
}): SiteDesign {
  const override = new URLSearchParams(search).get('design');
  if (isSiteDesign(override)) {
    // Explicit URL choice is authoritative even when storage is disabled.
    try { storage?.setItem(DESIGN_STORAGE_KEY, override); } catch { /* optional */ }
    return override;
  }
  // Old preview key intentionally ignored once: its classic/Terra choices
  // were made before V1 rollout. Only new explicit choices persist.
  try {
    const saved = storage?.getItem(DESIGN_STORAGE_KEY);
    if (isSiteDesign(saved)) return saved;
  } catch { /* optional */ }
  return v1Default ? 'cimabecco-v1' : terraDefault ? 'terra' : 'classic';
}
