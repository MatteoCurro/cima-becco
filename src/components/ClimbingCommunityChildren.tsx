import {useEffect,useState} from 'react';
import {supabase} from '../lib/api';
import {ClimbingContributionPanel,type ClimbingSubject} from './ClimbingContributionPanel';
import type {ClimbingState} from '../lib/climbingContributions';
/** Revision-approved community additions stay separate from the source catalog. */
export function ClimbingCommunityChildren({parentId,onSignIn,depth=0}:{parentId:string;onSignIn:()=>void;depth?:number}){
 const [rows,setRows]=useState<ClimbingState[]>([]),[selected,setSelected]=useState<ClimbingSubject|null>(null);
 useEffect(()=>{let active=true;setRows([]);setSelected(null);void supabase.from('climbing_entity_state').select('entity_id,entity_kind,version,facts,updated_at').contains('facts',{parentId}).in('entity_kind',['sector','subsector','route']).order('updated_at',{ascending:false}).limit(150).then(({data,error})=>{if(active&&!error)setRows(((data??[]) as ClimbingState[]).filter(row=>String(row.facts.__withdrawn)!=='true'));});return()=>{active=false;};},[parentId]);
 if(!rows.length)return null;
 return <section className="cb-climb-community-children"><small>DALLA COMMUNITY</small><h2>Nuove vie e settori</h2><p>Contributi degli utenti, distinti dal catalogo originale e non verificati automaticamente.</p><ul>{rows.map(row=>{const name=String(row.facts.name||'Elemento senza nome'),grade=row.facts.gradeReported,scale=row.facts.gradeSystemReported;return <li key={row.entity_id}><div><strong>{name}</strong><small>{row.entity_kind==='route'?'Via':row.entity_kind==='sector'?'Settore':'Sottosettore'}{grade?' · '+grade+(scale?' '+scale:''):''}</small></div><button type="button" onClick={()=>setSelected(selected?.id===row.entity_id?null:{id:row.entity_id,kind:row.entity_kind,name,parentId})}>{selected?.id===row.entity_id?'Chiudi':'Collabora'}</button>{selected?.id===row.entity_id&&<div className="cb-climb-community-children__detail"><ClimbingContributionPanel selected={selected} onSignIn={onSignIn}/>{row.entity_kind!=='route'&&depth<2&&<ClimbingCommunityChildren parentId={row.entity_id} onSignIn={onSignIn} depth={depth+1}/>}</div>}</li>;})}</ul></section>;
}
