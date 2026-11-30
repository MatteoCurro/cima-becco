import {useEffect,useState} from 'react';
import {loadRoutesInBounds} from '../lib/routeTiles';
import {nearbyClimbingTrails,type ClimbingTrailNearby} from '../lib/nearbyClimbingTrails';
import {routeDetailHref} from '../lib/navigation';
import {ClimbingVectorCover} from './ClimbingVectorCover';

export function NearbyClimbingTrails({point}:{point:{lat:number;lng:number}|null}){
  const [results,setResults]=useState<ClimbingTrailNearby[]>([]);
  useEffect(()=>{
    let active=true;
    setResults([]);
    if(!point)return()=>{active=false;};
    // Load only nearby map tiles and verify proximity against each GPX polyline.
    const deltaLat=1.2/111.2;
    const deltaLng=1.2/(111.2*Math.max(.2,Math.cos(point.lat*Math.PI/180)));
    void loadRoutesInBounds({
      south:point.lat-deltaLat,north:point.lat+deltaLat,
      west:point.lng-deltaLng,east:point.lng+deltaLng,
    }).then(routes=>{
      if(active)setResults(nearbyClimbingTrails(point,routes,4));
    }).catch(()=>{});
    return()=>{active=false;};
  },[point?.lat,point?.lng]);
  if(!results.length)return null;
  return <section className="cb-climb-nearby-trails" aria-label="Sentieri mappati vicino alla falesia">
    <h3>Sentieri nei dintorni</h3>
    <p>Tracce GPX pubblicate che iniziano, terminano o passano vicino al punto censito della falesia.
      La prossimità cartografica <strong>non garantisce un accesso percorribile alla parete</strong>.</p>
    <div className="cb-climb-nearby-cards">
      {results.map(({route,distanceM,relation})=><a
        key={route.slug} className="cb-climb-nearby-card"
        href={routeDetailHref(route.slug,route.source)}>
        <span className="cb-climb-nearby-thumbnail">
          <ClimbingVectorCover variant="trail"/>
          {route.photos?.[0]?.url&&<img src={route.photos[0].url}
            alt={route.photos[0].caption||'Paesaggio del sentiero '+route.name}
            loading="lazy" onError={e=>{e.currentTarget.style.display='none';}}/>}
        </span>
        <span className="cb-climb-nearby-text">
          <small>{relation==='endpoint'?'Partenza o arrivo vicino':'Traccia nelle vicinanze'}
            {' '}· {distanceM} m dalla falesia</small>
          <strong>{route.name}</strong>
          <span>{(route.distanceM/1000).toLocaleString('it-IT',{maximumFractionDigits:1})} km · Esplora la traccia</span>
        </span>
      </a>)}
    </div>
  </section>;
}
