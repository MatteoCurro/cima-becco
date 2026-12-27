import {useMemo} from 'react';
import type {Route} from '../types';
import {cumulativeDistances} from '../lib/elevation';

type Selection={segment:number;point:number};
/** The overview is schematic: only original GPX vertices are sent to the server. */
export function TrackPhotoLocationPicker({routes,value,confirmed,onChange}:{routes:Route[];value:Selection;confirmed:boolean;onChange:(value:Selection)=>void}){
 const geometry=useMemo(()=>{
  const coords=routes.flatMap(route=>route.coordinates.filter((_,i)=>i===0||i===route.coordinates.length-1||i%Math.max(1,Math.ceil(route.coordinates.length/900))===0));
  if(!coords.length)return null;
  const latitude=coords.reduce((sum,p)=>sum+p[1],0)/coords.length,longitudeScale=Math.max(.01,Math.cos(latitude*Math.PI/180));
  const xs=coords.map(p=>p[0]*longitudeScale),ys=coords.map(p=>p[1]);
  let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
  for(let i=0;i<xs.length;i++){minX=Math.min(minX,xs[i]);maxX=Math.max(maxX,xs[i]);minY=Math.min(minY,ys[i]);maxY=Math.max(maxY,ys[i]);}
  const scale=Math.min(560/Math.max(maxX-minX,1e-8),180/Math.max(maxY-minY,1e-8));
  const project=(point:readonly number[])=>({x:320+(point[0]*longitudeScale-(minX+maxX)/2)*scale,y:110-(point[1]-(minY+maxY)/2)*scale});
  const lines=routes.map((route,segment)=>{const stride=Math.max(1,Math.ceil(route.coordinates.length/900));const points=route.coordinates.flatMap((p,index)=>index%stride===0||index===route.coordinates.length-1?[{...project(p),index,segment}]:[]);return {stride,points};});
  return {project,lines};
 },[routes]);
 const distances=useMemo(()=>routes.map(route=>cumulativeDistances(route.coordinates)),[routes]);
 if(!geometry||!routes[value.segment]?.coordinates.length)return null;
 const segmentPoints=routes[value.segment].coordinates;
 const safePoint=Math.max(0,Math.min(value.point,segmentPoints.length-1));
 const selected=geometry.project(segmentPoints[safePoint]);
 const metres=distances[value.segment]?.[safePoint]??0,total=distances[value.segment]?.at(-1)??0;
 const middlePoint=distances[value.segment].reduce((best,d,index,all)=>Math.abs(d-total/2)<Math.abs(all[best]-total/2)?index:best,0);
 const distanceLabel=(m:number)=>(m/1000).toLocaleString('it-IT',{maximumFractionDigits:2})+' km';
 const pick=(event:React.MouseEvent<SVGSVGElement>)=>{
  const rect=event.currentTarget.getBoundingClientRect();if(!rect.width||!rect.height)return;
  const x=(event.clientX-rect.left)/rect.width*640,y=(event.clientY-rect.top)/rect.height*220;
  let best:{segment:number;index:number;distance:number}|null=null;
  for(const line of geometry.lines)for(const p of line.points){const d=(p.x-x)**2+(p.y-y)**2;if(!best||d<best.distance)best={segment:p.segment,index:p.index,distance:d};}
  if(!best)return;
  const points=routes[best.segment].coordinates,stride=geometry.lines[best.segment].stride,center=best.index;
  for(let i=Math.max(0,center-stride);i<=Math.min(points.length-1,center+stride);i++){const p=geometry.project(points[i]),d=(p.x-x)**2+(p.y-y)**2;if(d<best.distance)best={segment:best.segment,index:i,distance:d};}
  onChange({segment:best.segment,point:best.index});
 };
 return <div className="cb-photo-location">
  <div className="cb-photo-location__heading"><strong>Dove hai scattato?</strong><span>Seleziona un punto sulla traccia</span></div>
  <svg className="cb-photo-location__map" viewBox="0 0 640 220" preserveAspectRatio="none" role="img" aria-label="Tracciato schematico: tocca la linea per selezionare la posizione della foto" onClick={pick}>
   {geometry.lines.map((line,index)=><polyline key={index} points={line.points.map(p=>`${p.x},${p.y}`).join(' ')} fill="none" stroke="#fff" strokeWidth="11" strokeLinecap="round" strokeLinejoin="round"/>)}
   {geometry.lines.map((line,index)=><polyline key={index} points={line.points.map(p=>`${p.x},${p.y}`).join(' ')} fill="none" stroke="#174632" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"/>)}
   {confirmed&&<><circle cx={selected.x} cy={selected.y} r="13" fill="#ed2c79" stroke="#fff" strokeWidth="4"/><circle cx={selected.x} cy={selected.y} r="3" fill="#fff"/></>}
  </svg>
  <p className="cb-photo-location__hint">Tracciato schematico · tocca la linea o usa il cursore. Il punto appare anche sulla mappa.</p>
  {routes.length>1&&<label>Tratto <select value={value.segment} onChange={event=>onChange({segment:Number(event.target.value),point:0})}>{routes.map((_,i)=><option key={i} value={i}>Tratto {i+1}</option>)}</select></label>}
  <div className="cb-photo-location__position"><strong>{confirmed?'Punto selezionato':'Scegli un punto'}</strong><span>{confirmed?distanceLabel(metres)+' di '+distanceLabel(total):'Tocca la traccia o scegli inizio, metà o fine'}</span></div>
  <label className="cb-photo-location__range">Posizione sul tratto<input type="range" min={0} max={segmentPoints.length-1} value={safePoint} onChange={event=>onChange({segment:value.segment,point:Number(event.target.value)})} aria-valuetext={distanceLabel(metres)+' di '+distanceLabel(total)}/></label>
  <div className="cb-photo-location__quick">{[['Inizio',0],['Metà',middlePoint],['Fine',segmentPoints.length-1]].map(([label,index])=><button type="button" key={label} onClick={()=>onChange({segment:value.segment,point:Number(index)})}>{label}</button>)}</div>
  <p className="cb-photo-location__hint">Le foto aggiunte insieme avranno questa posizione. Per punti diversi, aggiungile separatamente.</p>
 </div>;
}
