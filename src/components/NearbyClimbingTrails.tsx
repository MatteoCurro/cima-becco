import {useEffect,useState} from 'react';
import {loadRoutesInBounds} from '../lib/routeTiles';
import {nearbyClimbingTrails,type ClimbingTrailNearby} from '../lib/nearbyClimbingTrails';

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
    <h3>Rete sentieristica nei dintorni</h3>
    <p>Contesto cartografico, non accessi documentati alla falesia.</p>
    <ul>{results.map(({route,distanceM})=><li key={route.slug}>{route.name} · {distanceM} m dalla falesia</li>)}</ul>
  </section>;
}
