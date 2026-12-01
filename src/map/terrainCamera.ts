/**
 * CimaBecco V1 · orientamento camera basato su campioni reali DEM.
 *
 * Non è una soluzione infallibile al problema dell'occlusione: la disponibilità
 * del DEM dipende dalle tile caricate, e la visibilità reale dipende da distanza,
 * FOV, pitch, rilievi esterni al campionamento e posizione dello schermo.
 *
 * Si seleziona la direzione con il minor rilievo interposto lungo una serie di
 * sezioni DEM. L'utente mantiene sempre il comando 2D e la possibilità di
 * ruotare la mappa: l'algoritmo non sposta mai i dati geografici.
 */
export interface LngLat { lng:number; lat:number }
export interface CameraVisibilityChoice {
  bearing:number;
  /** Punteggio euristico di ostacolo (non quota né clearance fisica misurata). */
  clearanceM:number;
  sampled:number;
  /** True when at least one candidate had enough elevation measurements. */
  measured:boolean;
}
const EARTH_RADIUS_M = 6371008.8;
const TO_RAD=Math.PI/180;
export function geoDestination(start:LngLat,heading:number,distanceM:number):LngLat {
  const b=heading*TO_RAD,d=distanceM/EARTH_RADIUS_M,lat=start.lat*TO_RAD,lng=start.lng*TO_RAD;
  const latitude=Math.asin(Math.sin(lat)*Math.cos(d)+Math.cos(lat)*Math.sin(d)*Math.cos(b));
  const longitude=lng+Math.atan2(Math.sin(b)*Math.sin(d)*Math.cos(lat),
    Math.cos(d)-Math.sin(lat)*Math.sin(latitude));
  return {lat:latitude/TO_RAD,lng:((longitude/TO_RAD+540)%360)-180};
}
const CANDIDATE_BEARINGS=[0,45,90,135,180,225,270,315] as const;
const LINE_STEPS=9;
function lineCost(
  target:LngLat,
  bearing:number,
  lookup:(point:LngLat)=>number|null,
  distanceM:number,
):{cost:number;sampled:number}{
  // map bearing points towards the target: viewer stands behind it.
  const viewer=geoDestination(target,bearing+180,distanceM);
  const viewerHeight=lookup(viewer),targetHeight=lookup(target);
  if(viewerHeight===null||targetHeight===null||
    !Number.isFinite(viewerHeight)||!Number.isFinite(targetHeight))
    return {cost:Number.POSITIVE_INFINITY,sampled:0};
  // Margine euristico per la visibilità, non una quota della camera dichiarata come misurata.
  const cameraHeight=viewerHeight+Math.max(130,distanceM*.13);
  const targetTop=targetHeight+42;
  let sampled=2,obstruction=0;
  for(let i=1;i<LINE_STEPS;i++){
    const t=i/LINE_STEPS;
    const point=geoDestination(viewer,bearing,distanceM*t);
    const ground=lookup(point);
    if(ground===null||!Number.isFinite(ground))continue;
    sampled++;
    const clearHeight=cameraHeight+(targetTop-cameraHeight)*t;
    obstruction+=Math.max(0,ground-clearHeight+25)*t;
  }
  return {cost:obstruction+(LINE_STEPS+1-sampled)*90,sampled};
}
/** Altimetry score, not a guarantee of absolute line-of-sight. */
export function chooseClearTerrainBearing(
  target:LngLat,
  lookup:(point:LngLat)=>number|null,
  distanceM=1400,
  preferred=0,
):CameraVisibilityChoice {
  if(!Number.isFinite(target.lat)||!Number.isFinite(target.lng))
    return {bearing:preferred,clearanceM:0,sampled:0,measured:false};
  const ordered=[...CANDIDATE_BEARINGS].sort((a,b)=>{
    const diff=(n:number)=>Math.abs(((n-preferred+540)%360)-180);
    return diff(a)-diff(b);
  });
  let best:{bearing:number;cost:number;sampled:number}|null=null;
  for(const bearing of ordered){
    const result=lineCost(target,bearing,lookup,distanceM);
    if(result.sampled<Math.round(LINE_STEPS*.55))continue;
    // Small bias towards current orientation, to avoid unnecessary rotation
    // when several views have similar relief clearance.
    const delta=Math.abs(((bearing-preferred+540)%360)-180);
    const cost=result.cost+delta*.22;
    if(!best||cost<best.cost)best={bearing,cost,sampled:result.sampled};
  }
  return best?{
    bearing:best.bearing,clearanceM:best.cost,sampled:best.sampled,measured:true,
  }:{bearing:preferred,clearanceM:0,sampled:0,measured:false};
}
