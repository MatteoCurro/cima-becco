import {useEffect,useState,type FormEvent} from 'react';
import {supabase} from '../lib/api';
import {useAtlasEditorialPublished} from '../lib/atlasEditorialPublished';
import './refugeManagerServices.css';

type Information={description:string|null;opening:string|null;phone:string|null;email:string|null;website:string|null;booking_url:string|null;updated_at:string};
type Field='description'|'opening'|'phone'|'email'|'website'|'booking_url';
type Form=Record<Field,string>;
const fields:Field[]=['description','opening','phone','email','website','booking_url'];
const empty=():Form=>({description:'',opening:'',phone:'',email:'',website:'',booking_url:''});
function useInformation(atlasId:string){
 const [row,setRow]=useState<Information|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(false),[revision,setRevision]=useState(0);
 useEffect(()=>{const abort=new AbortController();setRow(null);setLoading(true);setError(false);
  void supabase.from('cima_refuge_manager_information').select('description,opening,phone,email,website,booking_url,updated_at').eq('atlas_id',atlasId).abortSignal(abort.signal).maybeSingle().then(({data,error})=>{
   if(abort.signal.aborted)return;if(error)setError(true);else setRow(data as Information|null);setLoading(false);
  },()=>{if(!abort.signal.aborted){setError(true);setLoading(false);}});
  return()=>abort.abort();
 },[atlasId,revision]);
 return {row,loading,error,reload:()=>setRevision(value=>value+1)};
}
const safeHttps=(value:string|null)=>{if(!value)return null;try{const url=new URL(value);return url.protocol==='https:'?url.href:null;}catch{return null;}};
export function RefugePublicInformation({atlasId,canonicalDescription}:{atlasId:string;canonicalDescription?:string}){
 const {row}=useInformation(atlasId);
 const {data:published}=useAtlasEditorialPublished('refuge');
 const normalize=(text:string|null|undefined)=>(text??'').trim().replace(/\s+/g,' ');
 const note=row?.description&&normalize(row.description)!==normalize(published?.description??canonicalDescription)?row.description:null;
 if(!row||!(note||fields.some(field=>field!=='description'&&row[field])))return null;
 const website=safeHttps(row.website),booking=safeHttps(row.booking_url);
 return <section className="cb-refuge-manager-services cb-refuge-manager-information" aria-label="Informazioni aggiornate dal gestore">
  <h2>Dal gestore</h2><p>Informazioni aggiornate il {new Date(row.updated_at).toLocaleDateString('it-IT')}.</p>
  {note&&<p className="cb-refuge-manager-information__text">{note}</p>}
  {row.opening&&<p><strong>Apertura: </strong>{row.opening}</p>}
  <div className="cb-refuge-manager-information__links">
   {row.phone&&<a href={'tel:'+row.phone.replace(/[^+\d]/g,'')}>Chiama {row.phone}</a>}
   {row.email&&<a href={'mailto:'+row.email}>Scrivi al rifugio</a>}
   {website&&<a href={website} target="_blank" rel="noopener noreferrer">Sito del rifugio ↗</a>}
   {booking&&<a href={booking} target="_blank" rel="noopener noreferrer">Prenota ↗</a>}
  </div>
 </section>;
}
export function RefugeManagerInformation({atlasId}:{atlasId:string}){
 const {row,loading,error,reload}=useInformation(atlasId);
 const [form,setForm]=useState<Form>(empty),[base,setBase]=useState<string|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 useEffect(()=>{if(!loading&&!error){setForm(Object.fromEntries(fields.map(field=>[field,row?.[field]??''])) as Form);setBase(row?.updated_at??null);}},[row,loading,error]);
 function set(field:Field,value:string){setForm(current=>({...current,[field]:value}));}
 async function save(event:FormEvent){event.preventDefault();if(busy)return;
  if([form.website,form.booking_url].some(value=>value.trim()&&!safeHttps(value.trim()))){setMessage('I link devono iniziare con https://.');return;}
  setBusy(true);setMessage('');
  try{const {data,error}=await supabase.rpc('cima_org_set_refuge_information',{p_atlas_id:atlasId,p_expected_updated_at:base,
   p_description:form.description,p_opening:form.opening,p_phone:form.phone,p_email:form.email,p_website:form.website,p_booking_url:form.booking_url});
   if(error?.code==='PT409'){setMessage('Le informazioni sono cambiate nel frattempo. Copia il tuo testo e ricarica prima di salvare.');return;}
   if(error||typeof data!=='string')throw error;
   setBase(data);setMessage('Informazioni pubblicate sulla scheda.');
  }catch{setMessage('Salvataggio non riuscito. Controlla i campi e riprova.');}finally{setBusy(false);}
 }
 if(loading)return <p role="status">Caricamento informazioni…</p>;
 if(error)return <p role="alert">Informazioni non disponibili. <button type="button" onClick={reload}>Riprova</button></p>;
 return <form className="cb-refuge-manager-information__form" onSubmit={save}>
  <p>Aggiorna i riferimenti utili e, se serve, una nota distinta dalla descrizione principale. Le informazioni compaiono subito nella sezione Dal gestore.</p>
  <label>Nota del gestore (facoltativa)<textarea rows={5} maxLength={4000} value={form.description} onChange={event=>set('description',event.target.value)}/></label>
  <label>Periodo e orari di apertura<textarea rows={2} maxLength={500} value={form.opening} onChange={event=>set('opening',event.target.value)} placeholder="Per esempio: aperto da giugno a settembre"/></label>
  <label>Telefono<input type="tel" maxLength={40} value={form.phone} onChange={event=>set('phone',event.target.value)}/></label>
  <label>Email<input type="email" maxLength={254} value={form.email} onChange={event=>set('email',event.target.value)}/></label>
  <label>Sito web<input type="url" maxLength={500} placeholder="https://" value={form.website} onChange={event=>set('website',event.target.value)}/></label>
  <label>Link prenotazioni<input type="url" maxLength={500} placeholder="https://" value={form.booking_url} onChange={event=>set('booking_url',event.target.value)}/></label>
  <button type="submit" className="ac-btn primary" disabled={busy}>{busy?'Salvataggio…':'Pubblica informazioni'}</button>
  {message&&<p role="status">{message}</p>}
 </form>;
}
