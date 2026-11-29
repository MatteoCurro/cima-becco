/** Shared parking panel, source G0 only. Renders no empty block when data
 * are missing. The mapped location is NOT verified as a vehicle entrance.
 */
import { useEffect, useState } from 'react';
import { DetailSectionHeading } from './DetailPrimitives';
import { FaIcon } from './FaIcon';
import {
  nearestMappedParking, parkingDirectionsUrl, parkingMapSearchUrl,
  type NearbyParkingCandidate, type ParkingAnchor,
} from '../lib/nearbyParking';
import './nearbyParking.css';

function distanceLabel(metres: number) {
  return metres < 1000
    ? Math.round(metres) + ' m'
    : (metres / 1000).toLocaleString('it-IT', { maximumFractionDigits: 1 }) + ' km';
}

function accessLabel(access: NearbyParkingCandidate['accessClass']) {
  if (access === 'reported_public') return 'Accesso segnalato pubblico (OSM)';
  if (access === 'permissive') return 'Accesso permissivo segnalato (OSM)';
  return 'Accesso non specificato';
}

export function NearbyParking({
  anchor, id = 'cb-parking-nearby',
}: {
  anchor: ParkingAnchor;
  id?: string;
}) {
  const { lat, lng, kind } = anchor;
  const [items, setItems] = useState<NearbyParkingCandidate[]>([]);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let live = true;
    setLoaded(false);
    void nearestMappedParking({ lat, lng, kind }, { limit: 3, maxKm: 10 })
      .then(parking => {
        if (live) {
          setItems(parking);
          setLoaded(true);
        }
      })
      .catch(() => {
        if (live) {
          setItems([]);
          setLoaded(true);
        }
      });
    return () => { live = false; };
  }, [lat, lng, kind]);
  if (!loaded || items.length === 0) return null;

  return <section id={id} className="cb-detail-group cb-location-section cb-nearby-parking"
                  aria-label="Parcheggi mappati nelle vicinanze">
    <DetailSectionHeading kicker="SOSTA E AVVICINAMENTO"
      title="PARCHEGGI MAPPATI NELLE VICINANZE."
      description={anchor.kind === 'verified_trailhead'
        ? 'Distanze dal punto di partenza documentato, calcolate in linea d’aria.'
        : anchor.kind === 'route_start'
          ? 'Distanze dall’inizio della traccia, non dall’accesso carrabile verificato.'
          : 'Distanze dal punto geografico della scheda, non da un punto d’accesso accertato.'}/>
    <ol className="cb-nearby-parking-list">
      {items.map(p => <li key={p.id} className="cb-nearby-parking-item">
        <div className="cb-nearby-parking-heading">
          <strong>{p.name || 'Parcheggio censito OSM'}</strong>
          <span>{distanceLabel(p.straightLineDistanceM)}</span>
        </div>
        <p className="cb-nearby-parking-info">
          {accessLabel(p.accessClass)}
          {p.feeReported === 'yes' ? ' · Pagamento dichiarato' : ''}
          {p.feeReported === 'no' ? ' · Gratuito secondo OSM' : ''}
          {p.capacityReported ? ' · ' + p.capacityReported + ' posti dichiarati' : ''}
        </p>
        <div className="cb-nearby-parking-actions">
          <a href={parkingMapSearchUrl(p)} target="_blank" rel="noopener noreferrer">
            <FaIcon name="map" size={13}/> Apri posizione
          </a>
          <a href={parkingDirectionsUrl(p)} target="_blank" rel="noopener noreferrer">
            <FaIcon name="location-dot" size={13}/> Indicazioni indicative
          </a>
        </div>
      </li>)}
    </ol>
    <p className="cb-nearby-parking-disclaimer">
      Posizioni e distanze OSM in linea d’aria, non su strada o sentiero.
      Il punto può essere al centro del parcheggio e non all’ingresso.
      Verifica accesso carrabile, orari, tariffe e condizioni sul posto;
      le indicazioni esterne non garantiscono che la sosta sia utilizzabile.
    </p>
  </section>;
}
