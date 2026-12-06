import { useEffect, useState } from 'react';
import { DATA_BASE, loadDataset, type Dataset } from '../lib/venues';
import type { Route } from '../types';
import { HomeV1 } from './HomeV1';
import {focusPilotSlot,loadFocusPilotSlot,validFocusPilotStart} from '../lib/homeFocusPilot';
import type {FocusPilotAtlasScene} from '../map/focusPilotAtlasScene';

const PILOT_START:unknown=import.meta.env.VITE_CIMABECCO_FOCUS_PILOT_START;

export function Landing() {
  const [dataset,setDataset]=useState<Dataset|null>(null);
  const [featuredRoutes,setFeaturedRoutes]=useState<Route[]>([]);
  const [slot,setSlot]=useState(()=>focusPilotSlot(PILOT_START,new Date()));
  const [pilot,setPilot]=useState<{slot:number;scene:FocusPilotAtlasScene}|null>(null);
  useEffect(()=>{
    if(!validFocusPilotStart(PILOT_START))return;
    const update=()=>setSlot(focusPilotSlot(PILOT_START,new Date()));
    const interval=window.setInterval(update,60_000);
    document.addEventListener('visibilitychange',update);
    return()=>{window.clearInterval(interval);document.removeEventListener('visibilitychange',update);};
  },[]);
  useEffect(()=>{
    if(slot===null)return;
    const controller=new AbortController();
    const timeout=window.setTimeout(()=>controller.abort(),6000);
    void loadFocusPilotSlot(slot,DATA_BASE,controller.signal).then(scene=>{
      if(scene&&!controller.signal.aborted)setPilot({slot,scene});
    }).finally(()=>window.clearTimeout(timeout));
    return()=>{controller.abort();window.clearTimeout(timeout);};
  },[slot]);
  useEffect(()=>{
    let active=true;
    void loadDataset().then(d=>{if(active)setDataset(d);}).catch(()=>{});
    void fetch(import.meta.env.BASE_URL+'data/featured-routes.json')
      .then(response=>response.ok?response.json() as Promise<{routes:Route[]}>:null)
      .then(doc=>{if(active)setFeaturedRoutes(Array.isArray(doc?.routes)?doc.routes:[]);})
      .catch(()=>{});
    return()=>{active=false;};
  },[]);
  return <HomeV1 routes={[...featuredRoutes,...(dataset?.routes??[])]}
    pilotScene={pilot?.slot===slot?pilot?.scene:null}/>;
}

