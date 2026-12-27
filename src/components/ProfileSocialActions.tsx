import {useEffect,useState} from 'react';
import {supabase} from '../lib/api';
import {useAuthUser} from '../lib/auth';

type Relation={id:string;sender_id:string;receiver_id:string;status:'pending'|'accepted'};
export function ProfileSocialActions({userId}:{userId:string}){
 const user=useAuthUser();const [relation,setRelation]=useState<Relation|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[available,setAvailable]=useState(false);
 const [following,setFollowing]=useState(false),[followReady,setFollowReady]=useState(false);
 const currentUserId=user?.id;
 useEffect(()=>{let active=true;setFollowing(false);setFollowReady(false);if(!currentUserId||currentUserId===userId)return;void supabase.from('cima_user_follows').select('followed_id').eq('follower_id',currentUserId).eq('followed_id',userId).maybeSingle().then(({data,error})=>{if(active&&!error){setFollowing(Boolean(data));setFollowReady(true);}});return()=>{active=false;};},[currentUserId,userId]);
 useEffect(()=>{let active=true;setRelation(null);setAvailable(false);
  if(!currentUserId||currentUserId===userId)return;
  void supabase.from('cima_friendships').select('id,sender_id,receiver_id,status').or(`sender_id.eq.${userId},receiver_id.eq.${userId}`).maybeSingle().then(({data,error})=>{if(active&&!error){setRelation(data as Relation|null);setAvailable(true);}});
  return()=>{active=false;};},[currentUserId,userId]);
 if(!user)return <a className="ac-btn soft" href="/#account">Accedi per conoscere la community</a>;
 if(user.id===userId)return <a className="ac-btn soft" href="/#settings/profile">Modifica il profilo</a>;
 const toggleFollow=async()=>{if(!user||busy||!followReady)return;setBusy(true);setError('');try{const result=following?await supabase.from('cima_user_follows').delete().eq('follower_id',user.id).eq('followed_id',userId):await supabase.from('cima_user_follows').insert({follower_id:user.id,followed_id:userId});if(result.error)throw result.error;setFollowing(!following);}catch{setError('Impossibile aggiornare i profili seguiti. Riprova.');}finally{setBusy(false);}};
 const act=async(kind:'request'|'accept'|'cancel'|'block')=>{setBusy(true);setError('');try{
  if(kind==='request'){const {data,error}=await supabase.from('cima_friendships').insert({sender_id:user.id,receiver_id:userId}).select('id,sender_id,receiver_id,status').single();if(error)throw error;setRelation(data as Relation);}
  else if(kind==='accept'&&relation){const {data,error}=await supabase.from('cima_friendships').update({status:'accepted',accepted_at:new Date().toISOString()}).eq('id',relation.id).select('id');if(error||!data?.length)throw error??Error();setRelation({...relation,status:'accepted'});}
  else if(kind==='cancel'&&relation){const {data,error}=await supabase.from('cima_friendships').delete().eq('id',relation.id).select('id');if(error||!data?.length)throw error??Error();setRelation(null);}
  else if(kind==='block'){const {error}=await supabase.from('cima_social_blocks').insert({owner_id:user.id,blocked_id:userId});if(error)throw error;setRelation(null);setFollowing(false);setFollowReady(false);setAvailable(false);}
 }catch{setError('Operazione non riuscita. Puoi inviare fino a 20 richieste al giorno.');}finally{setBusy(false);}};
 return <div className="cb-profile-social-actions">
  {followReady&&<button className="ac-btn soft" disabled={busy} aria-pressed={following} onClick={()=>void toggleFollow()}>{following?'Non seguire più':'Segui'}</button>}
  {available&&!relation&&<button className="ac-btn primary" disabled={busy} onClick={()=>void act('request')}>Chiedi amicizia</button>}
  {available&&relation?.status==='pending'&&relation.receiver_id===user.id&&<><button className="ac-btn primary" disabled={busy} onClick={()=>void act('accept')}>Accetta amicizia</button><button className="ac-btn soft" disabled={busy} onClick={()=>void act('cancel')}>Rifiuta</button></>}
  {available&&relation?.status==='pending'&&relation.sender_id===user.id&&<button className="ac-btn soft" disabled={busy} onClick={()=>void act('cancel')}>Annulla richiesta</button>}
  {available&&relation?.status==='accepted'&&<><a className="ac-btn primary" href={'/#account/amici?persona='+encodeURIComponent(userId)}>Scrivi un messaggio</a><button className="ac-btn soft" disabled={busy} onClick={()=>void act('cancel')}>Rimuovi amicizia</button></>}
  {available&&<button className="ac-btn soft" disabled={busy} onClick={()=>void act('block')}>Blocca</button>}
  {error&&<p role="alert">{error}</p>}
 </div>;
}
