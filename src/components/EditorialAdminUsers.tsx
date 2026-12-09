import {useEffect,useState} from 'react';
import {supabase} from '../lib/api';
type UserRow={id:string;name:string;email:string|null;created_at:string;last_sign_in_at:string|null;verified:boolean;public_profile:boolean;administrator:boolean;suspended:boolean};
type Result={total:number;rows:UserRow[]};
const fmt=(x:string|null)=>x?new Date(x).toLocaleString('it-IT'):'—';
export function EditorialAdminUsers(){
 const [query,setQuery]=useState(''),[search,setSearch]=useState(''),[page,setPage]=useState(0),[attempt,setAttempt]=useState(0),[data,setData]=useState<Result|null>(null),[error,setError]=useState(false);
 useEffect(()=>{const abort=new AbortController();setData(null);setError(false);
 void supabase.rpc('cima_admin_users_page',{p_search:search,p_offset:page*30}).abortSignal(abort.signal).then(({data,error})=>{if(abort.signal.aborted)return;if(error||!data){setError(true);return;}setData(data as Result);});return()=>abort.abort();
 },[search,page,attempt]);
 return <section aria-label="Utenti registrati"><p>Anagrafica degli account registrati. Consultazione riservata agli amministratori; ruoli e credenziali non sono modificabili da questo pannello.</p>
 <form className="cb-editorial-catalog__filters" onSubmit={e=>{e.preventDefault();setSearch(query.trim());setPage(0);setAttempt(n=>n+1);}}><label>Nome, email o ID<input value={query} maxLength={100} onChange={e=>setQuery(e.target.value)} type="search"/></label><button className="btn btn-accent">Cerca</button></form>
 {error?<p role="alert">Non riesco a leggere gli account. <button className="btn btn-light" onClick={()=>setAttempt(n=>n+1)}>Riprova</button></p>:!data?<p role="status">Caricamento…</p>:<>
 <div className="cb-editorial-workspace__bar"><strong>{data.total.toLocaleString('it-IT')} {search?'risultati':'account registrati'}</strong></div>
 {!data.rows.length?<p>Nessun account trovato.</p>:<ul className="cb-editorial-catalog__list">{data.rows.map(u=><li key={u.id}><strong>{u.name}</strong><p>{u.email??'Email non disponibile'} · {u.administrator?'Amministratore':'Utente'} · {u.suspended?'Sospeso':u.verified?'Verificato':'Da verificare'}</p><small>Registrazione: {fmt(u.created_at)} · Ultimo accesso: {fmt(u.last_sign_in_at)} · Profilo {u.public_profile?'pubblico':'non pubblico'}</small><details><summary>Identificativo account</summary><code>{u.id}</code></details></li>)}</ul>}
 <nav className="cb-editorial-workspace__bar" aria-label="Pagine utenti"><button className="btn btn-light" disabled={page===0} onClick={()=>setPage(n=>n-1)}>Precedente</button><span>Pagina {page+1} di {Math.max(1,Math.ceil(data.total/30))}</span><button className="btn btn-light" disabled={(page+1)*30>=data.total} onClick={()=>setPage(n=>n+1)}>Successiva</button></nav>
 </>}
 </section>;
}
