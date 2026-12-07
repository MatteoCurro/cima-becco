import type {AtlasIconName} from '../components/AtlasIcon';
export type EditorialCatalogCategory='trail'|'summit'|'ferrata'|'refuge'|'bivouac'|'village'|'climbing'|'gym'|'cai'|'lake'|'pass'|'trek';
export const EDITORIAL_CATALOG_CATEGORIES:Record<EditorialCatalogCategory,{label:string;icon:AtlasIconName}>;
export function editorialCatalogCategory(path:unknown):EditorialCatalogCategory|null;
export function catalogName(title:unknown,seo:unknown,jsonLd:unknown):string|null;
