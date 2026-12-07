import type { Route } from '../types';
type Landmark = { name: string; kind: 'rifugio'|'bivacco'|'borgo'|'summit'; distanceM: number; sourceId: string };
type Point = Pick<Landmark,'kind'|'name'> & { id: string; lat: number; lng: number };
export function numberedTrailRef(route: Route): string|null;
export function numberedTrailTitle(route: Route & {titleLandmark?: Landmark}): string|null;
export function indexTrailLandmarks(points: Point[]): Map<string,Point[]>;
export function findTrailLandmark(route: Route, indexed: Map<string,Point[]>): Landmark|null;
export function trailGeographicalArea(route: Route): string;
