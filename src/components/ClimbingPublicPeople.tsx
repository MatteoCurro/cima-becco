import {useEffect,useState} from 'react';
import {supabase,publicUrl} from '../lib/api';
import {publicProfileHref} from '../lib/accountNavigation';
import {Avatar} from './Avatar';
type Person={display_name:string;avatar_path:string|null};
export function ClimbingPublicPeople({routeIds}:{routeIds:readonly string[]}){
 const [people,setPeople]=useState<Person[]>([]);const key=routeIds.join('\u001f');
 useEffect(()=>{let active=true;setPeople([]);if(!key)return()=>{active=false;};const ids=key.split('\u001f');if(ids.length>2000)return()=>{active=false;};void supabase.rpc('cima_climbing_public_people',{p_routes:ids}).then(({data,error})=>{if(active&&!error)setPeople((data??[]) as Person[]);});return()=>{active=false;};},[key]);
 return <section className="cb-crag-people"><small>COMMUNITY</small><h2>Chi ha condiviso una salita</h2>{people.length?<div className="cb-crag-people__list">{people.map(person=>{const href=publicProfileHref(person.display_name);return href?<a key={person.display_name} href={href}><Avatar url={person.avatar_path?publicUrl('avatars',person.avatar_path):null} username={person.display_name} size={44}/><span>{person.display_name}</span></a>:null;})}</div>:<p>Le salite compaiono qui quando gli utenti scelgono di condividerle sul proprio profilo pubblico.</p>}<a href="/#account">Apri il mio Becco ↗</a></section>;
}
