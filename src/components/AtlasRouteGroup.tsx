import type { Route } from '../types';
import { trailTitle } from '../lib/routeEditorial';

/** La stessa riga di sentiero per paesi generici e comuni G2. */
export function AtlasRouteGroup({title,items}:{title:string;items:Route[]}) {
  if(!items.length)return null;
  return <section className="cb-atlas-nearby">
    <h3>{title} <span>{items.length}</span></h3>
    <p>Contesto cartografico: la vicinanza non documenta un itinerario o un accesso.</p>
    <ul className="cb-atlas-routes">{items.map(route=><li key={route.slug}>
      <strong>{trailTitle(route)}</strong> · {(route.distanceM/1000).toLocaleString('it-IT',{maximumFractionDigits:1})} km
    </li>)}</ul>
  </section>;
}

