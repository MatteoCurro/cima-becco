import {useEffect,useState} from 'react';
import {supabase} from '../lib/api';
import {REFUGE_AMENITIES} from '../lib/refugeEditorial';
import './refugeManagerServices.css';

type Service={service:string;available:boolean;updated_at:string};
function useServices(atlasId:string){
 const [rows,setRows]=useState<Service[]|null>(null);
 const [error,setError]=useState(false);
 const [revision,setRevision]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();setError(false);
  void supabase.from('cima_refuge_services').select('service,available,updated_at')
   .eq('kind','refuge').eq('atlas_id',atlasId).abortSignal(controller.signal).then(({data,error})=>{
    if(controller.signal.aborted)return;
    if(error){setError(true);return;}setRows((data??[]) as Service[]);
   });
  return()=>controller.abort();
 },[atlasId,revision]);
 return {rows,error,reload:()=>setRevision(n=>n+1)};
}

/** A separate, explicitly attributed source; it does not overwrite Atlas facts. */
export function RefugePublicServices({atlasId}:{atlasId:string}){
 const {rows}=useServices(atlasId);
 const entries=REFUGE_AMENITIES.flatMap(item=>{
  const row=rows?.find(r=>r.service===item.key);
  return row?[{...item,...row}]:[];
 });
 if(!entries.length)return null;
 const newest=entries.reduce((a,b)=>a.updated_at>b.updated_at?a:b).updated_at;
 return <section className="cb-refuge-manager-services" aria-label="Servizi dichiarati dal gestore">
  <h3>Servizi dichiarati dal gestore</h3>
  <p>Ultimo aggiornamento: {new Date(newest).toLocaleDateString('it-IT')}.</p>
  <ul>{entries.map(item=><li key={item.key}><strong>{item.label}</strong><span>{item.available?'Disponibile':'Non disponibile'}</span></li>)}</ul>
 </section>;
}

export function RefugeManagerServices({atlasId}:{atlasId:string}){
 const {rows,error,reload}=useServices(atlasId);
 const [pending,setPending]=useState<string|null>(null);
 const [message,setMessage]=useState('');
 async function save(service:string,available:boolean|null){
  if(pending)return;
  setPending(service);setMessage('');
  try{
   const {error}=await supabase.rpc('cima_org_set_refuge_service',{p_atlas_id:atlasId,p_service:service,p_available:available});
   if(error)throw error;
   setMessage('Servizio aggiornato.');reload();
  }catch{setMessage('Aggiornamento non riuscito. Controlla la connessione e riprova.');}
  finally{setPending(null);}
 }
 return <section className="cb-refuge-manager-services">
  <h3>Servizi del rifugio</h3><p>Attiva o disattiva i servizi. Le informazioni sono mostrate come dichiarazioni del gestore; i dati non indicati rimangono sconosciuti.</p>
  {error?<p role="alert">Servizi non disponibili. <button type="button" onClick={reload}>Riprova</button></p>:!rows?<p role="status">Caricamento servizi…</p>:
  <ul>{REFUGE_AMENITIES.map(item=>{
   const row=rows.find(r=>r.service===item.key);
   return <li key={item.key}><strong>{item.label}</strong><div>
    <label className="cb-service-switch"><input type="checkbox" role="switch" aria-label={item.label} checked={row?.available===true} disabled={pending!==null} onChange={event=>void save(item.key,event.target.checked)}/><span className="cb-service-switch__track" aria-hidden="true"/><span>{!row?'Non indicato':row.available?'Disponibile':'Non disponibile'}</span></label>
    {row&&<button type="button" disabled={pending!==null} onClick={()=>void save(item.key,null)}>Non indicato</button>}
   </div></li>;
  })}</ul>}
  {message&&<p role="status">{message}</p>}
 </section>;
}
