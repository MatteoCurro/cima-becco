import {useCallback,useEffect,useState,type FormEvent} from 'react';
import {supabase} from '../lib/api';
import {useAuthUser} from '../lib/auth';
import {locate,NEAR_ME_OPTIONS} from '../lib/geolocation';
import {Modal} from './Modal';
import {AuthModal} from './AuthModal';
import './communitySuggestion.css';

const KINDS=[['refuge','Rifugio'],['bivouac','Bivacco'],['gym','Palestra'],['summit','Cima'],['lake','Lago'],['pass','Passo'],['ferrata','Ferrata'],['trail','Sentiero'],['trekking','Trekking'],['settlement','Paese'],['other','Altro luogo']] as const;
const label=(kind:string)=>KINDS.find(([id])=>id===kind)?.[1]??kind;
type Suggestion={id:string;kind:string;name:string;latitude:number|null;longitude:number|null;note:string;status:'pending'|'processed'|'rejected';created_at:string};

export function ContributionLauncher(){
 const user=useAuthUser();
 const [open,setOpen]=useState(false),[auth,setAuth]=useState(false);
 const [kind,setKind]=useState<string>('refuge'),[name,setName]=useState(''),[note,setNote]=useState('');
 const [point,setPoint]=useState<{lat:number;lng:number}|null>(null),[locating,setLocating]=useState(false);
 const [busy,setBusy]=useState(false),[sent,setSent]=useState(false),[error,setError]=useState('');
 function position(){setLocating(true);locate(NEAR_ME_OPTIONS,p=>{setPoint({lat:p.lat,lng:p.lng});setLocating(false);},()=>{setLocating(false);setError('Posizione non disponibile. Puoi inviare la proposta senza coordinate.');});}
 async function submit(event:FormEvent){event.preventDefault();if(!user||busy||name.trim().length<3)return;setBusy(true);setError('');try{
  const {data,error}=await supabase.rpc('cima_submit_community_suggestion',{p_kind:kind,p_name:name.trim(),p_latitude:point?.lat??null,p_longitude:point?.lng??null,p_note:note.trim()});
  if(error||typeof data!=='string')throw error;setSent(true);
 }catch{setError('Invio non riuscito. Verifica di aver confermato la tua email e riprova.');}finally{setBusy(false);}}
 const close=useCallback(()=>{setOpen(false);setSent(false);setName('');setNote('');setPoint(null);setError('');},[]);
 return <><button type="button" className="site-header-cta cb-contribution-launch" onClick={()=>setOpen(true)} aria-label="Aggiungi un luogo o una traccia"><svg className="cb-contribution-plus" width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M10 3v14M3 10h14" stroke="currentColor" strokeWidth="2"/></svg><span className="cb-contribution-label">Aggiungi</span></button>
 {open&&<Modal title="Aggiungi a Cima Becco" onClose={close}>
  <div className="cb-community-add">
   <div className="cb-community-add__links"><a href="/falesie/?contribuisci=site" onClick={close}>Aggiungi una falesia <span>→</span></a><a href="/falesie/" onClick={close}>Aggiungi un settore o una via <span>→</span></a><a href="/#account/tracce" onClick={close}>Condividi un itinerario GPX <span>→</span></a></div>
   <h3>Proponi un luogo</h3>
   {sent?<p role="status">Proposta inviata. La redazione la controllerà prima di aggiungerla all’Atlante.</p>:!user?<><p>Accedi per inviare un contributo.</p><button className="btn btn-accent" type="button" onClick={()=>setAuth(true)}>Accedi o registrati</button></>:<form onSubmit={submit}>
    <label>Che cosa vuoi aggiungere?<select value={kind} onChange={e=>setKind(e.target.value)}>{KINDS.map(([id,text])=><option key={id} value={id}>{text}</option>)}</select></label>
    <label>Nome<input required minLength={3} maxLength={150} value={name} onChange={e=>setName(e.target.value)} placeholder="Nome del luogo"/></label>
    <button type="button" onClick={position} disabled={locating}>{locating?'Cerco la posizione…':point?'Posizione aggiunta ✓':'Usa la mia posizione (facoltativo)'}</button>
    {point&&<p>{point.lat.toFixed(5)}, {point.lng.toFixed(5)} <button type="button" onClick={()=>setPoint(null)}>Rimuovi posizione</button></p>}
    <label>Altre informazioni <small>facoltativo</small><textarea rows={2} maxLength={1200} value={note} onChange={e=>setNote(e.target.value)} placeholder="Dove si trova? Aggiungi un riferimento utile."/></label>
    {error&&<p role="alert">{error}</p>}
    <button className="btn btn-accent" type="submit" disabled={busy||name.trim().length<3}>{busy?'Invio…':'Invia proposta'}</button>
    <p>La proposta viene verificata prima della pubblicazione.</p>
   </form>}
  </div>
 </Modal>}
 {auth&&<AuthModal onClose={()=>setAuth(false)}/>}
 </>;
}

function useSuggestions(admin:boolean){
 const [rows,setRows]=useState<Suggestion[]|null>(null),[error,setError]=useState(false),[revision,setRevision]=useState(0);
 useEffect(()=>{const c=new AbortController();let query=supabase.from('cima_community_suggestions').select('id,kind,name,latitude,longitude,note,status,created_at').order('created_at',{ascending:admin}).limit(50);if(admin)query=query.eq('status','pending');
  void query.abortSignal(c.signal).then(result=>{if(c.signal.aborted)return;if(result.error)setError(true);else{setError(false);setRows((result.data??[]) as Suggestion[]);}});return()=>c.abort();},[admin,revision]);
 return {rows,error,reload:()=>setRevision(n=>n+1)};
}
export function MyCommunitySuggestions(){
 const {rows,error,reload}=useSuggestions(false);
 if(error)return <p role="alert">Proposte non disponibili. <button onClick={reload}>Riprova</button></p>;
 return <section className="cb-community-queue"><h2>Luoghi proposti</h2>{!rows?<p>Caricamento…</p>:!rows.length?<p>Nessuna proposta inviata.</p>:<ul>{rows.map(row=><li key={row.id}><strong>{row.name}</strong> · {label(row.kind)}<small>{row.status==='pending'?'In verifica':row.status==='processed'?'Esaminata dalla redazione':'Non approvata'}</small></li>)}</ul>}</section>;
}
export function CommunitySuggestionReview(){
 const {rows,error,reload}=useSuggestions(true);const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 async function review(id:string,status:'processed'|'rejected'){if(busy)return;setBusy(true);setMessage('');try{const result=await supabase.rpc('cima_review_community_suggestion',{p_id:id,p_status:status});if(result.error||result.data!==true)throw result.error;reload();}catch{setMessage('Operazione non confermata. Ricarica e riprova.');}finally{setBusy(false);}}
 return <section className="cb-community-queue"><h2>Proposte della community</h2><p>Verifica la scheda e crea o aggiorna il contenuto nel CMS prima di segnare la proposta come esaminata.</p>
 {error?<p role="alert">Coda non disponibile. <button onClick={reload}>Riprova</button></p>:!rows?<p>Caricamento…</p>:!rows.length?<p>Nessuna proposta in attesa.</p>:<ul>{rows.map(row=><li key={row.id}><strong>{row.name}</strong> · {label(row.kind)}<small>{new Date(row.created_at).toLocaleDateString('it-IT')}</small>{row.latitude!==null&&row.longitude!==null&&<p>Posizione: {row.latitude}, {row.longitude}</p>}{row.note&&<p>{row.note}</p>}<a href="/amministrazione/">Apri il CMS</a> <button disabled={busy} onClick={()=>void review(row.id,'processed')}>Segna esaminata</button> <button disabled={busy} onClick={()=>void review(row.id,'rejected')}>Respingi</button></li>)}</ul>}
 {message&&<p role="alert">{message}</p>}</section>;
}
