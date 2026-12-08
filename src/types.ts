import type { AtlasEntityMetadata } from './lib/atlasDossier';

/**
 * Core domain model.
 *
 * The unit of the app is a *venue* — somewhere you go to gain elevation. An HDB
 * block is one kind of venue; a hill is another. Venues have zero or more
 * *routes* attached, and a route may span several venues (the Southern Ridges
 * traverse touches Mount Faber, Telok Blangah and Kent Ridge), so the
 * relationship is many-to-many in both directions.
 */

export type VenueType =
  | 'hill' // natural high ground — Bukit Timah, Mount Faber
  | 'stairs' // a dedicated public staircase — Marang Trail, park steps
  | 'hdb_block' // residential block, climbed by stairwell
  | 'park' // park connector / nature park with usable relief
  | 'carpark' // multi-storey carpark
  | 'bridge'; // pedestrian overhead bridge

/**
 * How much we trust a venue's elevation numbers.
 * - `estimated`  — derived by formula (HDB: storeys × 2.8 m) or a rough seed value
 * - `dem`        — sampled from the bundled terrain model
 * - `community`  — someone measured or sourced it and opened a PR
 * - `verified`   — corroborated against an authoritative source
 */
export type ElevationSource = 'estimated' | 'dem' | 'community' | 'verified';

export interface VenuePhoto {
  file: string;
  credit?: string | null;
  license?: string;
  licenseUrl?: string;
  sourceUrl?: string;
  source?: string;
}

export interface Venue extends AtlasEntityMetadata {
  slug: string;
  name: string;
  type: VenueType;
  lat: number;
  lng: number;

  /**
   * Elevation of the top above sea level, in metres. Absent when unknown — the
   * generated dataset omits empty fields rather than writing them out ~10,800
   * times over.
   */
  summitM?: number | null;
  /**
   * Elevation gained from the usual starting point to the top, in metres.
   * This — not `summitM` — is the number that matters for training: Bukit Timah
   * tops out at ~163 m but you only climb ~120 m of it from the visitor centre.
   */
  gainM: number | null;

  elevationSource: ElevationSource;

  /** HDB blocks only. */
  storeys?: number | null;
  yearCompleted?: number | null;
  town?: string | null;
  blkNo?: string | null;
  street?: string | null;

  /** Slugs of routes that touch this venue. Populated at build time. */
  routeSlugs: string[];

  /** Free-text context: access, gate hours, whether the stairwell is open. */
  notes?: string;

  /**
   * Primary Mapillary or open-licence photo used on cards. Attribution must be shown.
   */
  photo?: VenuePhoto;

  /** Full 2–3 photo gallery when additional open-licence photos are available. */
  photos?: VenuePhoto[];

  /**
   * In the tallest few percent of everything mapped. Relative rather than a
   * fixed metre threshold, so it still means something in another country.
   */
  notable?: boolean;

  /** Aggregated from data/reviews.json at build time. Absent when unrated. */
  rating?: { average: number; count: number };
}

export type RouteSurface = 'trail' | 'stairs' | 'road' | 'boardwalk' | 'mixed';
/** Solo attività a piedi: escursioni, trail running e vie ferrate. */
export type RouteActivity = 'hike' | 'trail' | 'ferrata';
export type RouteDifficulty = 'easy' | 'moderate' | 'hard';
/** Classificazione CAI: T, E, EE, EEA. Non attribuirla quando la fonte non la dichiara. */
export type CaiDifficulty = 'T' | 'E' | 'EE' | 'EEA';

/** A single point on a route: [lng, lat, elevation in metres]. */
export type RoutePoint = [number, number, number];

/** POI OSM realmente vicino alla polilinea (non indica accessibilità). */
export interface RouteStop {
  slug: string;
  name: string;
  kind: 'rifugio' | 'bivacco' | 'borgo';
  relation: 'partenza' | 'passaggio' | 'arrivo';
  distanceM: number;
  /** Posizione approssimativa lungo la geometria, da 0 a 1. */
  at: number;
}

/** Presenza geografica vicino alla traccia, non garanzia di acqua o accesso. */
export interface RouteWaterSource {
  slug: string;
  name: string;
  kind: 'fontanella' | 'sorgente' | 'rubinetto';
  potable: 'yes' | 'no' | 'unknown';
  distanceM: number;
  at: number;
}

export interface Route extends AtlasEntityMetadata {
  slug: string;
  name: string;

  /** Slugs of the venues this route touches, in the order it reaches them. */
  venueSlugs: string[];
  /** Rifugi e borghi vicini alla traccia, verificati in fase di importazione. */
  stops?: RouteStop[];
  /** Fonti idriche fino a 120 m dal GPX; potabilità esplicitamente distinta. */
  waterSources?: RouteWaterSource[];

  distanceM: number;
  gainM: number;
  lossM: number;
  elevationAvailable?: boolean;
  /** Community routes only: failed the quality checks, so only its uploader can see it. */
  held?: boolean;
  /** Community routes only: turned down by a moderator, so only its uploader can see it. */
  rejected?: boolean;
  loop: boolean;

  surface?: RouteSurface;
  difficulty?: RouteDifficulty;

  coordinates: RoutePoint[];

  /** `local` means saved in this browser only. */
  source: 'curated' | 'community' | 'local';
  /** GitHub handle of whoever contributed the GPX, for credit. */
  contributor?: string;
  description?: string;
  /** Coarse country of the start point, derived at build time. */
  country?: string;
  /** Where the GPX came from, and under what terms it is republished. */
  sourceUrl?: string;
  licence?: string;

  activity?: RouteActivity;
  /** Metadati certificati dalla fonte, separati dalle stime ricavate dalla geometria. */
  caiDifficulty?: CaiDifficulty;
  caiTrailNumber?: string;
  /** Numero/segnavia del sentiero, indipendentemente dall'ente gestore. */
  trailRef?: string;
  /** Identificativo Wikidata per eventuali descrizioni e media con licenza compatibile. */
  wikidataId?: string;
  osmcSymbol?: string;
  sacScale?: string;
  viaFerrataScale?: string;
  operator?: string;
  network?: string;
  /** Istruzioni descrittive originali solo quando la licenza ne permette il riuso. */
  officialDescriptionUrl?: string;
  /** Campo informativo: foto geolocalizzate collegate al tracciato e attribuite. */
  photos?: { url: string; sourceUrl: string; author?: string; license?: string; caption?: string }[];
  /** Data dell'ultimo aggiornamento dei metadati sorgente, se conosciuta. */
  sourceUpdatedAt?: string;
  /** When the GPX was recorded (first timestamp), if the file says. Older tracks may predate trail changes. */
  recordedAt?: string;
  /** Where EG/EL came from: the device, or worldwide terrain tiles when the file had none. */
  elevationSource?: 'gps' | 'terrain' | 'dem';
  /** Documented parts of a Cima Becco loop proposal, not a CAI designation. */
  proposalKind?: 'closed-loop';
  proposalStart?: { label: string; source: string };
  proposalLegs?: { slug: string; code: string; orientation: 'source-forward' | 'source-reverse' }[];
  /** OSM2CAI catalogue state, preserved only when explicit in the source. */
  caiSda?: 0 | 1 | 2 | 3 | 4;
  /** Original file, for routes contributed through the site. */
  gpxUrl?: string;
  /** Community routes only: how often the GPX file was fetched. */
  downloads?: number;
}

/**
 * Header for the bundled terrain model. The elevations themselves live in a
 * sibling `.bin` as a row-major Int16Array running north-to-south, west-to-east.
 */
export interface DemHeader {
  west: number;
  south: number;
  east: number;
  north: number;
  width: number;
  height: number;
  /** Value standing in for "no data" in the Int16 grid. */
  noData: number;
  attribution: string;
}

export interface VenueDataset {
  generatedAt: string;
  venues: Venue[];
}

export interface RouteDataset {
  generatedAt: string;
  routes: Route[];
}
