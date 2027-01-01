import type {AtlasIconName} from '../components/AtlasIcon';
export type EditorialCatalogCategory='trail'|'summit'|'ferrata'|'refuge'|'bivouac'|'village'|'climbing'|'gym'|'cai'|'lake'|'pass'|'trek'|'ski'|'alpine'|'itinerary'|'person';
export const EDITORIAL_CATALOG_CATEGORIES:Record<EditorialCatalogCategory,{label:string;icon:AtlasIconName}>;
export function editorialCatalogCategory(path:unknown):EditorialCatalogCategory|null;
export function catalogName(title:unknown,seo:unknown,jsonLd:unknown):string|null;

export type CanonicalCatalogKind='trail'|'summit'|'ferrata'|'refuge'|'bivouac'|'settlement'|'municipality'|'climbing_crag'|'climbing_sector'|'climbing_route'|'gym'|'cai'|'lake'|'pass'|'trekking'|'ski_tour'|'alpine_route'|'itinerary'|'person';
export type CatalogIdentity={kind:CanonicalCatalogKind;id:string;aliases:string[]};
export function catalogIdentity(category:unknown,kind:unknown,id:unknown,aliases?:unknown):CatalogIdentity|null;
export function catalogTerritory(...values:unknown[]):string|null;
export function sourceIdentityAliases(sourceIds?:Record<string,unknown>):string[];
export function finalizeEditorialCatalog<T extends {category:EditorialCatalogCategory;path:string;archive:boolean;identity:CatalogIdentity|null}>(input:T[]):{version:1;rows:T[];identityAudit:{counts:Record<string,{total:number;identified:number;archive:number;unresolved:number}>;collisions:{path:string;reason:string}[]}};
export function catalogMatches(row:{name:string;territory?:string|null},term:string):boolean;
