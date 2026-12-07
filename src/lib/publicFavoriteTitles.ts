import { DATA_BASE } from './venues';

const indexes = {
  cai: {file:'cai-new-trails-v1.json', slug:/^osm-hiking-[1-9]\d*$/},
  excursions: {file:'external-excursions-v1.json', slug:/^(?:memo-anpi|rpe-piemonte)-[a-z0-9-]+$/},
} as const;
type Index = keyof typeof indexes;
const currentNames = new Map<Index, Promise<ReadonlyMap<string,string>>>();

/** These public indexes provide route titles without geometric tiles. */
function loadNames(index: Index): Promise<ReadonlyMap<string, string>> {
  const cached = currentNames.get(index);
  if (cached) return cached;
  const {file, slug} = indexes[index];
  const pending = fetch(DATA_BASE + '/' + file)
    .then(async response => {
      if (!response.ok) throw new Error('Indice titoli pubblici non disponibile');
      const payload: unknown = await response.json();
      if (!Array.isArray(payload)) throw new Error('Indice titoli pubblici non valido');
      const names = new Map<string, string>();
      for (const row of payload) {
        if (!row || typeof row.slug !== 'string' || !slug.test(row.slug) ||
          typeof row.name !== 'string' || !row.name.trim() || row.name.length > 200) continue;
        names.set(row.slug, row.name.trim());
      }
      return names;
    })
    .catch(() => {
      currentNames.delete(index);
      return new Map<string, string>();
    });
  currentNames.set(index,pending);
  return pending;
}

export async function loadPublicFavoriteTitles(slugs: readonly string[]): Promise<ReadonlyMap<string,string>> {
  const families = (Object.keys(indexes) as Index[]).filter(index=>slugs.some(slug=>indexes[index].slug.test(slug)));
  const titles = await Promise.all(families.map(loadNames));
  const result = new Map<string,string>();
  for (const slug of slugs) for (const source of titles) {
    const name=source.get(slug);
    if(name)result.set(slug,name);
  }
  return result;
}
