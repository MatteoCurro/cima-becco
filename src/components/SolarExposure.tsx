import {useEffect,useId,useMemo,useRef,useState} from 'react';
import type {RoutePoint} from '../types';
import './solarExposure.css';
type SunState='sole'|'ombra'|'notte';
const clock=(minutes:number)=>`${String(Math.floor(minutes/60)%24).padStart(2,'0')}:${String(minutes%60).padStart(2,'0')}${minutes>=1440?' (+1g)':''}`;
function currentMinutes(){const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Rome',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date());return Math.floor((Number(parts.find(p=>p.type==='hour')?.value)*60+Number(parts.find(p=>p.type==='minute')?.value))/5)*5;}
function today(){return new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Rome',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}
export function SolarExposure({point,points,context,name}:{name?:string;point?:{lat:number;lng:number}|null;points?:readonly RoutePoint[];context?:string}){
 const timeId=useId();
 const ref=useRef<HTMLElement>(null),[visible,setVisible]=useState(false),[day,setDay]=useState(today),[minutes,setMinutes]=useState(currentMinutes);
 const [states,setStates]=useState<SunState[]|null>(null),[message,setMessage]=useState('');
 const coords=useMemo(()=>points?.length?points.map(p=>[p[0],p[1]] as [number,number]):point?[[point.lng,point.lat] as [number,number]]:[],[points,point?.lat,point?.lng]);
 const route=coords.length>1, key=JSON.stringify(coords);
 useEffect(()=>{const el=ref.current;if(!el)return;if(typeof IntersectionObserver==='undefined'){setVisible(true);return;}const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){setVisible(true);observer.disconnect();}},{rootMargin:'200px'});observer.observe(el);return()=>observer.disconnect();},[]);
 useEffect(()=>{setStates(null);},[key]);
 useEffect(()=>{if(!visible||!coords.length||!day||!Number.isFinite(minutes))return;let cancelled=false;setMessage('Aggiornamento della stima…');
  void import('../lib/solarExposure').then(async m=>m.estimateExposure(route?m.sampleRoute(coords):coords,day,minutes,route))
   .then(value=>{if(!cancelled){setStates(value);setMessage('');}}).catch(()=>{if(!cancelled){setStates(null);setMessage('Stima non disponibile per questo luogo.');}});
  return()=>{cancelled=true;};
 // The serialized coordinates keep the calculation stable across parent re-renders.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[visible,key,day,minutes,route]);
 const lit=states?.filter(x=>x==='sole').length??0;
 const windows:{from:number;to:number}[]=[];
 if(states&&!route){states.forEach((value,i)=>{if(value!=='sole')return;const last=windows.at(-1);if(last&&last.to===i*30)last.to=(i+1)*30;else windows.push({from:i*30,to:(i+1)*30});});}
 const intervals=windows.map(({from,to})=>`${clock(from)}–${to===1440?'24:00':clock(to)}`).join(', ');
 const dateLabel=day.split('-').reverse().join('/');
 return <section ref={ref} className="cb-solar-exposure" aria-label="Sole e ombra">
  <div className="cb-solar-exposure-head"><div><small>LUCE SUL TERRITORIO</small><h3>Sole e ombra</h3></div><label>Data<input type="date" value={day} onChange={e=>setDay(e.target.value)}/></label></div>
  {route&&<div className="cb-solar-exposure-controls cb-solar-exposure-time"><label htmlFor={timeId}>Ora scelta <output>{clock(minutes)}</output></label><input id={timeId} type="range" min="0" max="1435" step="5" value={minutes} onChange={e=>setMinutes(Number(e.target.value))} aria-label="Ora per sole e ombra lungo la traccia"/><div className="cb-solar-exposure-axis"><span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>24:00</span></div></div>}
  {states?<><div className="cb-solar-exposure-bar" aria-busy={!!message} role="img" aria-label={route?`Lungo il percorso: circa ${Math.round(lit/states.length*100)}% dei punti campionati al sole`:`Sole stimato per circa ${Math.round(lit*30/60*10)/10} ore`}>
   {states.map((value,i)=><span key={i} className={'is-'+value} title={value}/>)}</div>
   <div className="cb-solar-exposure-axis"><span>{route?'Inizio':'00:00'}</span><span>{route?'Metà':'06:00'}</span><span>{route?'Fine':'12:00'}</span>{!route&&<><span>18:00</span><span>24:00</span></>}</div>
   {!route&&<p className="cb-solar-exposure-windows"><strong>{windows.length?`Sole stimato: ${intervals}`:'Nessuna fascia di sole stimata'}</strong></p>}
   {route&&<p className="cb-solar-exposure-windows">Luce stimata sull’intera traccia alle <strong>{clock(minutes)}</strong></p>}
   <p><strong>{route?`${Math.round(lit/states.length*100)}% circa del percorso al sole`:`${Math.round(lit/2*10)/10} h circa di sole`}</strong> · <span className="cb-solar-exposure-legend"><i className="is-sole"/> Sole <i className="is-ombra"/> Ombra <i className="is-notte"/> Notte</span></p>
   {!route&&<p>{name?`${name}: `:''}il {dateLabel}, {windows.length?`il sole sul terreno è stimato nelle fasce ${intervals}.`:'non risultano fasce di sole sul terreno nella stima.'}</p>}
  </>:<p role="status">{message||(!coords.length?'Posizione non disponibile.':'Stima disponibile scorrendo la pagina.')}</p>}
  {states&&message&&<p role="status">{message}</p>}
  <p className="cb-solar-exposure-note">Stima del terreno{route?'':' a intervalli di 30 minuti'}, non considera nuvole, alberi o edifici.{route?' Ogni tratto è valutato alla stessa ora; il grafico segue lo sviluppo della traccia.':' Non considera l’orientamento della parete.'}{context?' '+context:''}</p>
 </section>;
}
