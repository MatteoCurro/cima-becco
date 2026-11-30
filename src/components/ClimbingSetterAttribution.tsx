import {useEffect,useState} from 'react';
import {SUPABASE_CONFIGURED,supabase} from '../lib/api';
type Attribution={username:string;userId:string;contributionId:string};
export function ClimbingSetterAttribution({routeId}:{routeId:string}){
 const [setters,setSetters]=useState<Attribution[]>([]);
 useEffect(()=>{
  let active=true;setSetters([]);
  if(!SUPABASE_CONFIGURED)return;
  void (async()=>{
    const {data:claims,error}=await supabase.from('climbing_approved_credits')
      .select('contribution_id,author_id').eq('entity_id',routeId)
      .eq('action','claim').order('created_at',{ascending:true}).limit(15);
    if(error||!claims?.length)return;
    const ids=[...new Set(claims.map(x=>x.author_id).filter((x):x is string=>Boolean(x)))];
    if(!ids.length)return;
    const {data:profiles}=await supabase.from('cima_public_profiles')
       .select('user_id,display_name').in('user_id',ids).eq('is_public',true);
    if(!active)return;
    const byId=new Map((profiles??[]).map(row=>[row.user_id,row.display_name]));
    setSetters(claims.flatMap(claim=>{
      const username=byId.get(claim.author_id);
      return username?[{username,userId:claim.author_id,contributionId:claim.contribution_id}]:[];
    }));
  })().catch(()=>{});
  return()=>{active=false;};
 },[routeId]);
 if(!setters.length)return null;
 return <section className="cb-climb-setters" aria-label="Tracciatori attribuiti con verifica">
  <strong>Tracciatore / apritore verificato</strong>
  <p>Attribuzione confermata da una revisione editoriale, distinta dai dati tecnici di fonte.</p>
  <ul>{setters.map(setter=><li key={setter.contributionId}>
    <a href={'/#profilo/'+encodeURIComponent(setter.username)}>@{setter.username}</a>
  </li>)}</ul>
 </section>;
}
