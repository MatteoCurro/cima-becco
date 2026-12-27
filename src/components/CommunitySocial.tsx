import {useCallback,useEffect,useState} from 'react';
import {supabase} from '../lib/api';
import {publicProfileHref} from '../lib/accountNavigation';
type Friend={id:string;sender_id:string;receiver_id:string;status:'pending'|'accepted'};
type Profile={user_id:string;display_name:string};
type Message={id:string;sender_id:string;receiver_id:string;body:string;created_at:string};
export function CommunitySocial({userId}:{userId:string}){
 const [friends,setFriends]=useState<Friend[]>([]),[profiles,setProfiles]=useState<Profile[]>([]),[selected,setSelected]=useState<string|null>(()=>new URLSearchParams(location.hash.split('?')[1]??'').get('persona'));
 const [messages,setMessages]=useState<Message[]>([]),[text,setText]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[blocked,setBlocked]=useState<string[]>([]);
 const refresh=useCallback(async()=>{const {data,error}=await supabase.from('cima_friendships').select('id,sender_id,receiver_id,status').order('created_at',{ascending:false});if(error){setError('Amici al momento non disponibili.');return;}
  const rows=(data??[]) as Friend[];setFriends(rows);const b=await supabase.from('cima_social_blocks').select('blocked_id').eq('owner_id',userId);const blockedIds=(b.data??[]).map(r=>r.blocked_id);setBlocked(blockedIds);
  const ids=[...new Set([...rows.map(r=>r.sender_id===userId?r.receiver_id:r.sender_id),...blockedIds])];
  if(ids.length){const p=await supabase.from('cima_public_profiles').select('user_id,display_name').in('user_id',ids).eq('is_public',true);setProfiles((p.data??[]) as Profile[]);}else setProfiles([]);
 },[userId]);
 useEffect(()=>{void refresh();},[refresh]);
 const active=friends.find(f=>f.status==='accepted'&&(f.sender_id===selected||f.receiver_id===selected));
 const loadMessages=useCallback(async()=>{if(!selected||!active){setMessages([]);return;}
  const {data,error}=await supabase.from('cima_private_messages').select('id,sender_id,receiver_id,body,created_at').or(`and(sender_id.eq.${userId},receiver_id.eq.${selected}),and(sender_id.eq.${selected},receiver_id.eq.${userId})`).order('created_at',{ascending:false}).limit(100);
  if(error){setError('Messaggi non disponibili.');return;}setMessages(((data??[]) as Message[]).reverse());
 },[selected,active,userId]);
 useEffect(()=>{void loadMessages();const timer=window.setInterval(()=>void loadMessages(),15000);return()=>window.clearInterval(timer);},[loadMessages]);
 const name=(id:string)=>profiles.find(p=>p.user_id===id)?.display_name??'Profilo non disponibile';
 const decide=async(f:Friend,accept:boolean)=>{setBusy(true);setError('');try{const result=accept?await supabase.from('cima_friendships').update({status:'accepted',accepted_at:new Date().toISOString()}).eq('id',f.id).select('id'):await supabase.from('cima_friendships').delete().eq('id',f.id).select('id');if(result.error||!result.data?.length)throw Error();await refresh();}catch{setError('Non è stato possibile aggiornare la richiesta.');}finally{setBusy(false);}};
 const send=async()=>{if(!selected||!active||!text.trim()||busy)return;setBusy(true);setError('');try{const {error}=await supabase.from('cima_private_messages').insert({sender_id:userId,receiver_id:selected,body:text.trim()});if(error)throw error;setText('');await loadMessages();}catch{setError('Messaggio non inviato.');}finally{setBusy(false);}};
 const unblock=async(id:string)=>{const {error}=await supabase.from('cima_social_blocks').delete().eq('owner_id',userId).eq('blocked_id',id);if(error)setError('Impossibile sbloccare.');else await refresh();};
 const report=async(m:Message)=>{const reason=window.prompt('Il messaggio segnalato sarà visibile ai moderatori. Descrivi il problema (almeno 5 caratteri):');if(!reason||reason.trim().length<5)return;const {error}=await supabase.from('cima_social_reports').insert({reporter_id:userId,reported_id:m.sender_id,message_id:m.id,reason:reason.trim()});setError(error?'Segnalazione non inviata.':'Segnalazione inviata.');};
 return <section className="ac-card cb-social"><h2>Amici e messaggi</h2><p>Le richieste devono essere accettate prima di scambiare messaggi.</p>{error&&<p role="status">{error}</p>}
  <div className="cb-social__layout"><div><h3>Le tue persone</h3>{!friends.length&&<p>Nessuna amicizia o richiesta. Visita un profilo pubblico per iniziare.</p>}
  <ul>{friends.map(f=>{const other=f.sender_id===userId?f.receiver_id:f.sender_id,handle=profiles.find(p=>p.user_id===other)?.display_name,href=handle?publicProfileHref(handle):null;return <li key={f.id}>{href?<a href={href}><strong>{name(other)}</strong></a>:<strong>{name(other)}</strong>}{f.status==='accepted'?<button className="ac-btn soft" onClick={()=>setSelected(other)}>Messaggi</button>:f.receiver_id===userId?<><button className="ac-btn primary" disabled={busy} onClick={()=>void decide(f,true)}>Accetta</button><button className="ac-btn soft" disabled={busy} onClick={()=>void decide(f,false)}>Rifiuta</button></>:<span>Richiesta inviata</span>}</li>;})}</ul>
  {blocked.length>0&&<details><summary>Persone bloccate ({blocked.length})</summary>{blocked.map(id=><p key={id}><button className="ac-btn soft" onClick={()=>void unblock(id)}>Sblocca {name(id)}</button></p>)}</details>}</div>
  <div><h3>{active&&selected?'Messaggi con '+name(selected):'La tua conversazione'}</h3>{!active?<p>Seleziona un’amicizia per aprire i messaggi.</p>:<><ol className="cb-social__messages">{messages.map(m=><li key={m.id}><strong>{m.sender_id===userId?'Tu':name(m.sender_id)}</strong><p>{m.body}</p><small>{new Date(m.created_at).toLocaleString('it-IT')}</small>{m.sender_id!==userId&&<button className="ac-btn soft" onClick={()=>void report(m)}>Segnala</button>}</li>)}</ol><label>Messaggio<textarea value={text} maxLength={2000} onChange={e=>setText(e.target.value)}/></label><button className="ac-btn primary" disabled={busy||!text.trim()} onClick={()=>void send()}>Invia</button></>}</div></div>
 </section>;
}
