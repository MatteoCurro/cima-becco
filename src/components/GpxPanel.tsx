import { useMemo } from 'react';
import type { Route, Venue } from '../types';
import { computeGain, cumulativeDistances, totalDistanceM } from '../lib/elevation';
import { routeFromPoints } from '../lib/routes';
import { HEIGHT_LABEL, venueHeight } from '../lib/venues';
import { findOverlaps } from '../lib/routeAnalysis';
import { GpxContribution } from './GpxContribution';
import type { LoadedGpx } from './GpxDropzone';
import { ElevationProfile } from './ElevationProfile';
import { RouteTrim } from './RouteTrim';
import { TypeGlyph } from './TypeGlyph';
import { useUnits } from './UnitsContext';
import { downloadRoute } from './VenueCard';
import { CloseIcon, DownloadIcon } from './icons';
import { InfoTip, ElevationSourceLine, OverlapChips } from './RoutePanel';

interface GpxPanelProps {
  loaded: LoadedGpx;
  venuesBySlug: Map<string, Venue>;
  allRoutes: Route[];
  /** Places inside the kept range — the App re-links them as the trim moves. */
  venueSlugs: string[];
  /** Kept point range while trimming; the ends outside it draw ghosted on the map. */
  trim: [number, number] | null;
  onTrimChange: (trim: [number, number] | null) => void;
  hoverIndex: number | null;
  onHoverIndex: (index: number | null) => void;
  onClose: () => void;
  onPublished: (route: Route) => void;
  published: Route | null;
  spotlightSlug: string | null;
  onShowVenue: (slug: string) => void;
  onShowRoute: (slug: string) => void;
}

export function GpxPanel({
  loaded,
  venuesBySlug,
  allRoutes,
  venueSlugs,
  trim,
  onTrimChange,
  hoverIndex,
  onHoverIndex,
  onClose,
  published,
  spotlightSlug,
  onShowVenue,
  onShowRoute,
}: GpxPanelProps) {
  const units = useUnits();
  const name = loaded.name;
  // Everything the panel reports comes from the kept slice; the
  // map still shows the whole track so the cut is visible.
  const keptPoints = useMemo(
    () => (trim ? loaded.points.slice(trim[0], trim[1] + 1) : loaded.points),
    [loaded, trim],
  );
  const route = useMemo(
    () => routeFromPoints(name.trim() || loaded.name, keptPoints, venueSlugs),
    [loaded, keptPoints, name, venueSlugs],
  );
  const { gainM, lossM, minM, maxM } = useMemo(() => computeGain(keptPoints), [keptPoints]);
  const keptDistanceM = useMemo(() => totalDistanceM(keptPoints), [keptPoints]);
  // Where the kept range sits on the profile's distance axis, as 0–1 fractions.
  const keepRange = useMemo<[number, number] | null>(() => {
    if (!trim) return null;
    const distances = cumulativeDistances(loaded.points);
    const total = distances[distances.length - 1] || 1;
    return [distances[trim[0]] / total, distances[trim[1]] / total];
  }, [loaded.points, trim]);
  const overlaps = useMemo(() => findOverlaps(loaded.points, allRoutes), [loaded.points, allRoutes]);
  const linkedVenues = venueSlugs
    .map((slug) => venuesBySlug.get(slug))
    .filter((venue): venue is Venue => Boolean(venue));

  return (
    <section className="gpx-panel" aria-label={`Traccia importata: ${loaded.name}`}>
      <header className="gpx-panel-head">
        <div className="route-panel-title">
          <h2>{published?.name ?? (name.trim() || loaded.name)}</h2>
          <InfoTip>
            <ElevationSourceLine source={loaded.elevationSource} />
          </InfoTip>
        </div>
        <div className="gpx-panel-actions">
          <button type="button" className="gpx-icon-btn" onClick={() => downloadRoute(published ?? route)} aria-label="Download GPX" data-tip="Download GPX">
            <DownloadIcon size={15} />
          </button>
          <button type="button" className="gpx-close" onClick={onClose} aria-label="Close GPX panel">
            <CloseIcon size={12} />
          </button>
        </div>
      </header>

      <div className="gpx-stats">
        {[
          ['Distanza', units.distance(keptDistanceM)],
          ['Salita', units.height(gainM)],
          ['Discesa', units.height(lossM)],
          ['Quota max', units.height(maxM)],
          ['Quota min', units.height(minM)],
        ].filter(([label]) => label === 'Distanza' || loaded.hasElevation).map(([label, value]) => (
          <div className="gpx-stat" key={label}>
            <strong>{value}</strong>
            <span>{label}</span>
          </div>
        ))}
      </div>

      <div className="gpx-touches">
        <strong>Luoghi vicini</strong>
        {linkedVenues.length > 0 ? (
          linkedVenues.map((venue) => {
            const height = venueHeight(venue);
            return (
              <button
                type="button"
                key={venue.slug}
                className={venue.slug === spotlightSlug ? 'on' : undefined}
                aria-pressed={venue.slug === spotlightSlug}
                onClick={() => onShowVenue(venue.slug)}
              >
                <TypeGlyph type={venue.type} />
                {venue.name}
                {height && ` · ${units.height(height.value)} ${HEIGHT_LABEL[height.kind]}`}
              </button>
            );
          })
        ) : (
          <span>Nessun luogo mappato entro 150 m</span>
        )}
      </div>

      <OverlapChips overlaps={overlaps} onShowRoute={onShowRoute} />

      <ElevationProfile
        points={loaded.points}
        height={96}
        hoverIndex={hoverIndex}
        onHoverIndex={onHoverIndex}
        keepRange={keepRange}
      />
      {!published && <RouteTrim points={loaded.points} trim={trim} onChange={onTrimChange} />}

      <GpxContribution loaded={loaded} keep={keepRange} />
    </section>
  );
}
