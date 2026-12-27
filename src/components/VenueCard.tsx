import { track } from '../lib/analytics';
import { recordRouteDownload } from '../lib/api';
import type { Route, Venue } from '../types';
import { HEIGHT_LABEL, townName, venueHeight, venueKindLabel } from '../lib/venues';
import { VenueThumb } from './VenueThumb';
import { useUnits } from './UnitsContext';
import { RatingLabel } from './ResultsList';
import { ChevronRightIcon, CloseIcon, HeartIcon, ShareIcon } from './icons';
import { ShareDialog } from './ShareRouteDialog';
import { useState } from 'react';
import { toGpx } from '../lib/gpx';
import { saveFile } from '../lib/dom';

export function downloadRoute(route: Route) {
  track('gpx_download', route.slug);
  // Every download counts publicly; device-saved routes are not in the archive.
  if (route.source !== 'local') recordRouteDownload(route.slug);
  const gpx = toGpx(route.name, route.coordinates, [], route.elevationAvailable !== false);
  saveFile(new Blob([gpx], { type: 'application/gpx+xml' }), `${route.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.gpx`);
}

/** Use the operating system's file sheet; Garmin Connect remains the importer. */
export async function shareRouteWithGarmin(route:Route){
 const name=route.name.replace(/[^a-z0-9]+/gi,'-').toLowerCase()+'.gpx';
 const file=new File([toGpx(route.name,route.coordinates,[],route.elevationAvailable!==false)],name,{type:'application/gpx+xml'});
 try{if(navigator.share&&navigator.canShare?.({files:[file]})){await navigator.share({files:[file],title:route.name});return;}}
 catch(error){if(error instanceof Error&&error.name==='AbortError')return;}
 downloadRoute(route);
 window.alert('GPX scaricato. Aprilo in Garmin Connect o usa Importa, poi scegli «Invia al dispositivo».');
}

interface VenueCardProps {
  venue: Venue;
  routes: Route[];
  onClose: () => void;
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
  className?: string;
}

/** Compact summary anchored beside one map marker. */
export function VenueCard({
  venue,
  routes,
  onClose,
  isFavorite = false,
  onToggleFavorite,
  className,
}: VenueCardProps) {
  const height = venueHeight(venue);
  const [sharing, setSharing] = useState(false);
  const units = useUnits();
  const detail = [
    venueKindLabel(venue),
    venue.storeys != null ? `${venue.storeys} piani` : null,
    townName(venue.town),
  ]
    .filter(Boolean)
    .join(' · ');
  const routeLabel =
    routes.length > 0 ? ` · ${routes.length} ${routes.length === 1 ? 'percorso' : 'percorsi'}` : '';

  return (
    <aside className={['venue-card', className].filter(Boolean).join(' ')}>
      <div className="card-photo">
        <VenueThumb venue={venue} rounded={false} />
      </div>
      {onToggleFavorite && (
        <button
          type="button"
          className={`icon-btn card-favorite${isFavorite ? ' on' : ''}`}
          onClick={(event) => {
            event.stopPropagation();
            onToggleFavorite();
          }}
          aria-label={isFavorite ? 'Rimuovi dai preferiti' : 'Aggiungi ai preferiti'}
          title={isFavorite ? 'Rimuovi dai preferiti' : 'Aggiungi ai preferiti'}
        >
          <HeartIcon size={24} filled={isFavorite} />
        </button>
      )}
      <button
        type="button"
        className="icon-btn card-share"
        onClick={(event) => {
          event.stopPropagation();
          setSharing(true);
        }}
        aria-label="Share this place"
        aria-haspopup="dialog"
        title="Condividi"
      >
        <ShareIcon size={15} />
      </button>
      <button className="icon-btn card-close" onClick={onClose} aria-label="Chiudi">
        <CloseIcon size={14} />
      </button>

      {/* A new tab, as on Airbnb: the map keeps its place and selection. */}
      <a className="card-summary" href={`#venue/${venue.slug}`} target="_blank" rel="noopener">
        <div className="card-title-row">
          <h2>{venue.name}</h2>
          <RatingLabel rating={venue.rating} />
        </div>

        <p className="card-kind">{detail}</p>
        {height ? (
          <p className="card-height">
            <strong>{units.height(height.value)}</strong>
            <span>
              {` ${HEIGHT_LABEL[height.kind]}`}
              {routeLabel}
            </span>
          </p>
        ) : (
          <p className="card-height muted">Quota non disponibile{routeLabel}</p>
        )}
      </a>
      <a className="route-more-toggle venue-more-toggle" href={`#venue/${venue.slug}`} target="_blank" rel="noopener" aria-label={`Dettagli su ${venue.name}`}>
        <span>Apri scheda</span>
        <ChevronRightIcon size={13} />
      </a>
      {sharing && (
        <ShareDialog
          title="Share this place"
          name={venue.name}
          stats={[venueKindLabel(venue), height ? `${units.height(height.value)} ${HEIGHT_LABEL[height.kind]}` : null].filter(Boolean).join(' · ')}
          text={`${venue.name}${height ? `: ${units.height(height.value)} ${HEIGHT_LABEL[height.kind]}` : ''} su Cima Becco`}
          url={`${window.location.origin}${import.meta.env.BASE_URL}#venue/${encodeURIComponent(venue.slug)}`}
          onClose={() => setSharing(false)}
        />
      )}
    </aside>
  );
}
