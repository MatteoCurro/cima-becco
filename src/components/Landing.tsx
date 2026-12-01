import { useEffect, useState } from 'react';
import { loadDataset, type Dataset } from '../lib/venues';
import type { Route } from '../types';
import { HomeV1 } from './HomeV1';

export function Landing() {
  const [dataset,setDataset]=useState<Dataset|null>(null);
  const [featuredRoutes,setFeaturedRoutes]=useState<Route[]>([]);
  useEffect(()=>{
    let active=true;
    void loadDataset().then(d=>{if(active)setDataset(d);}).catch(()=>{});
    void fetch(import.meta.env.BASE_URL+'data/featured-routes.json')
      .then(response=>response.ok?response.json() as Promise<{routes:Route[]}>:null)
      .then(doc=>{if(active)setFeaturedRoutes(Array.isArray(doc?.routes)?doc.routes:[]);})
      .catch(()=>{});
    return()=>{active=false;};
  },[]);
  return <HomeV1 routes={[...featuredRoutes,...(dataset?.routes??[])]}/>;
}
