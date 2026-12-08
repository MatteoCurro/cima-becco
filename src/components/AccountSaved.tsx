import { accountHref, type SavedTab } from '../lib/accountRoute';
import { openMapWith } from '../lib/mapIntent';
import { useSavedPlaces, useSavedRoutes } from '../lib/saved';
import { useSavedDetails } from '../lib/savedDetails';
import { venueHeight } from '../lib/venues';
import { LinkTabs, Panel } from './AccountParts';
import { useUnits } from './UnitsContext';
import { HeartIcon } from './icons';
import {CanonicalSavedList} from './CanonicalFavorite';
import {canonicalFavoritesEnabled} from '../lib/canonicalFavorites';

interface RowSpec {
  slug: string;
  name: string;
  meta: string;
  open: () => void;
}

/** Panel: Saved. Routes and places saved to the account; each opens on the map. */
export function AccountSaved({ tab }: { tab: SavedTab }) {
  const units = useUnits();
  const routeSlugs = useSavedRoutes();
  const placeSlugs = useSavedPlaces();
  const details = useSavedDetails(routeSlugs, placeSlugs);

  const routeRows: RowSpec[] = [...routeSlugs].map((slug) => {
    const route = details.routes.get(slug);
    return {
      slug,
      name: route?.name ?? details.routeTitles?.get(slug) ?? (details.ready ? (/^osm[-_]hiking[-_]\d+$/.test(slug)?'Sentiero':'Percorso')+' (titolo non disponibile)' : 'Caricamento titolo…'), 
      meta: route ? `Percorso · ${units.distance(route.distanceM)} · +${units.height(route.gainM)}` : 'Percorso',
      open: () => openMapWith({ kind: 'route', slug }),
    };
  });
  const placeRows: RowSpec[] = [...placeSlugs].map((slug) => {
    const venue = details.places.get(slug);
    const height = venue ? venueHeight(venue) : null;
    return {
      slug,
      name: venue?.name ?? (details.ready?'Luogo (titolo non disponibile)':'Caricamento titolo…'),
      meta: height ? `Luogo · ${units.height(height.value)}` : 'Luogo',
      open: () => openMapWith({ kind: 'venue', slug }),
    };
  });
  const rows = tab === 'routes' ? routeRows : placeRows;
  const total = routeRows.length + placeRows.length;

  return (
    <Panel labelledBy="ac-saved-h">
      <div className="ac-panel-head">
        <h2 className="ac-h2" id="ac-saved-h">
          Salvati
        </h2>
      </div>
      <LinkTabs
        label="Tipi di preferiti"
        current={tab}
        tabs={[
          { id: 'routes', label: `Percorsi (${routeRows.length})`, href: accountHref.saved('routes') },
          { id: 'places', label: `Luoghi (${placeRows.length})`, href: accountHref.saved('places') },
          ...(canonicalFavoritesEnabled()?[{id:'entities' as const,label:'Altri preferiti',href:accountHref.saved('entities')}]:[]),
        ]}
      />
      <p className="ac-quiet">I tuoi preferiti, sincronizzati tra i dispositivi.</p>

      {tab==='entities'&&canonicalFavoritesEnabled()?<CanonicalSavedList/>:total === 0 ? (
        <div className="ac-empty">
          <p className="ac-empty-line">Non hai ancora salvato nulla. Usa il cuore sulla scheda per ritrovarla qui.</p>
          <a className="ac-btn primary" href="#map">
            Esplora la mappa
          </a>
        </div>
      ) : rows.length === 0 ? (
        <p className="ac-quiet">Nessun elemento salvato in questa categoria.</p>
      ) : (
        <ul className="ac-rows" aria-busy={!details.ready}>
          {rows.map((row) => (
            <li key={row.slug} className="ac-row">
              <span className="ac-heart" aria-hidden="true">
                <HeartIcon size={18} filled />
              </span>
              <span className="ac-row-text">
                <strong>{row.name}</strong>
                <small>{row.meta}</small>
              </span>
              <button type="button" className="ac-btn soft sm" onClick={row.open} aria-label={`Apri ${row.name} sulla mappa`}>
                Apri sulla mappa
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
