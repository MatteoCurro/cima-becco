import {useEffect,useMemo,useRef,useState} from 'react';
import type {RoutePoint} from '../types';
import './solarExposure.css';
type SunState='sole'|'ombra'|'notte';
const clock=(minutes:number)=>`${String(Math.floor(minutes/60)%24).padStart(2,'0')}:${String(minutes%60).padStart(2,'0')}${minutes>=1440?' (+1g)':''}`;
function today(){return new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Rome',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}
export function SolarExposure({point,points,durationMinutes,context,name}:{name?:string;point?:{lat:number;lng:number}|null;points?:readonly RoutePoint[];durationMinutes?:number;context?:string}){
 const ref=useRef<HTMLElement>(null),[visible,setVisible]=useState(false),[day,setDay]=useState(today),[start,setStart]=useState('08:00'),[duration,setDuration]=useState(Math.max(15,Math.round(durationMinutes||120)));
 const [states,setStates]=useState<SunState[]|null>(null),[message,setMessage]=useState('');
 const coords=useMemo(()=>points?.length?points.map(p=>[p[0],p[1]] as [number,number]):point?[[point.lng,point.lat] as [number,number]]:[],[points,point?.lat,point?.lng]);
 const route=coords.length>1, key=JSON.stringify(coords),minutes=/^\d{2}:\d{2}$/.test(start)?Number(start.slice(0,2))*60+Number(start.slice(3,5)):NaN;
 useEffect(()=>{const el=ref.current;if(!el)return;if(typeof IntersectionObserver==='undefined'){setVisible(true);return;}const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){setVisible(true);observer.disconnect();}},{rootMargin:'200px'});observer.observe(el);return()=>observer.disconnect();},[]);
 useEffect(()=>{if(!visible||!coords.length||!day||!Number.isFinite(minutes))return;let cancelled=false;setStates(null);setMessage('Calcolo sole e ombra…');
  void import('../lib/solarExposure').then(async m=>m.estimateExposure(route?m.sampleRoute(coords):coords,day,minutes,duration,route))
   .then(value=>{if(!cancelled){setStates(value);setMessage('');}}).catch(()=>{if(!cancelled)setMessage('Stima non disponibile per questo luogo.');});
  return()=>{cancelled=true;};
 // The serialized coordinates keep the calculation stable across parent re-renders.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[visible,key,day,minutes,duration,route]);
 const lit=states?.filter(x=>x==='sole').length??0;
 const windows:{from:number;to:number}[]=[];
 if(states&&!route){states.forEach((value,i)=>{if(value!=='sole')return;const last=windows.at(-1);if(last&&last.to===i*30)last.to=(i+1)*30;else windows.push({from:i*30,to:(i+1)*30});});}
 const intervals=windows.map(({from,to})=>`${clock(from)}–${to===1440?'24:00':clock(to)}`).join(', ');
 const dateLabel=day.split('-').reverse().join('/');
 return <section ref={ref} className="cb-solar-exposure" aria-label="Sole e ombra">
  <div className="cb-solar-exposure-head"><div><small>LUCE SUL TERRITORIO</small><h3>Sole e ombra</h3></div><label>Data<input type="date" value={day} onChange={e=>setDay(e.target.value)}/></label></div>
  {route&&<div className="cb-solar-exposure-controls"><label>Partenza<input type="time" value={start} onChange={e=>setStart(e.target.value)}/></label><label>Durata indicativa <span>min</span><input type="number" min="15" max="1440" step="15" value={duration} onChange={e=>{const n=Number(e.target.value);if(n>=15&&n<=1440)setDuration(n);}}/></label></div>}
  {states?<><div className="cb-solar-exposure-bar" role="img" aria-label={route?`Lungo il percorso: circa ${Math.round(lit/states.length*100)}% dei punti campionati al sole`:`Sole stimato per circa ${Math.round(lit*30/60*10)/10} ore`}>
   {states.map((value,i)=><span key={i} className={'is-'+value} title={value}/>)}</div>
   <div className="cb-solar-exposure-axis"><span>{route?start:'00:00'}</span><span>{route?clock(minutes+Math.round(duration/2)):'06:00'}</span><span>{route?clock(minutes+duration):'12:00'}</span>{!route&&<><span>18:00</span><span>24:00</span></>}</div>
   {!route&&<p className="cb-solar-exposure-windows"><strong>{windows.length?`Sole stimato: ${intervals}`:'Nessuna fascia di sole stimata'}</strong></p>}
   {route&&<p className="cb-solar-exposure-windows">Partenza {start} · arrivo stimato {clock(minutes+duration)}</p>}
   <p><strong>{route?`${Math.round(lit/states.length*100)}% circa del percorso al sole`:`${Math.round(lit/2*10)/10} h circa di sole`}</strong> · <span className="cb-solar-exposure-legend"><i className="is-sole"/> Sole <i className="is-ombra"/> Ombra <i className="is-notte"/> Notte</span></p>
   {!route&&<p>{name?`${name}: `:''}il {dateLabel}, {windows.length?`il sole sul terreno è stimato nelle fasce ${intervals}.`:'non risultano fasce di sole sul terreno nella stima.'}</p>}
  </>:<p role="status">{message||(!coords.length?'Posizione non disponibile.':'Stima disponibile scorrendo la pagina.')}</p>}
  <p className="cb-solar-exposure-note">Stima del terreno{route?'':' a intervalli di 30 minuti'}, non considera nuvole, alberi o edifici.{route?' La posizione lungo la traccia è stimata in base alla durata indicata.':' Non considera l’orientamento della parete.'}{context?' '+context:''}</p>
 </section>;
}
