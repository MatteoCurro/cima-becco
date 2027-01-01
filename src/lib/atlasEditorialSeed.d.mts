export const editorialSeedId: string;
export function isEditorialPath(path: unknown): path is string;
type EditorialIntro = {description: string; document?: unknown};
export function readEditorialSeed(node: Element | null, path: string): (EditorialIntro & {contacts: {}; photos: []; relations: []}) | null;
export function editorialSeedTag(path: string, value: EditorialIntro): string;
