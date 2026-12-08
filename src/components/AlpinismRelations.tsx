import { useState, type ReactNode } from 'react';
import { AtlasIcon, type AtlasIconName } from './AtlasIcon';
import { homeHref } from '../lib/navigation';

export type HistoryPhoto={url:string;sourceUrl:string;author:string;licence:string;kind:string;subject:string;caption:string};
const ROOT=import.meta.env.BASE_URL+'data/alpinism-preview/';
export const historyHref=(category:string,id:string)=>homeHref(category+'/'+encodeURIComponent(id));
/** Links from the source archive must resolve to the actual existing page in
 * THIS build, not to production which doesn't yet include the reverse relation. */
export function atlasLocalHref(value?:string|null){
  if(!value)return undefined;
  try{
    const u=new URL(value,'https://www.cimabecco.it/');
    if(u.hostname!=='www.cimabecco.it'&&u.hostname!=='cimabecco.it')return value;
    return import.meta.env.BASE_URL+u.pathname.replace(/^\//,'')+u.search+u.hash;
  }catch{return undefined;}
}
export function historyImageUrl(photo:HistoryPhoto){return photo.url.startsWith('media/')?ROOT+photo.url:photo.url;}
export function HistoryThumb({photo,name,icon}:{photo?:HistoryPhoto|null;name:string;icon:AtlasIconName}){
  const [failed,setFailed]=useState(false);
  return <span className={'card-thumb'+(!photo||failed?' placeholder':'')}>{photo&&!failed?<img src={historyImageUrl(photo)} alt={name} loading="lazy" decoding="async" onError={()=>setFailed(true)}/>:<span className="cb-history-card-placeholder"><AtlasIcon name={icon} size={27}/></span>}</span>;
}
export type HistoryCardData={id:string;name:string;href?:string|null;photo?:HistoryPhoto|null;icon:AtlasIconName;facts?:ReactNode};
/** Same photographic grid as VenueDetail's other related places. */
export function HistoryCards({items}:{items:readonly HistoryCardData[]}){
  const [expanded,setExpanded]=useState(false);
  if(!items.length)return null;
  const render=(r:HistoryCardData)=>{
    const body=<><HistoryThumb key={r.photo?.url||r.id} photo={r.photo} name={r.name} icon={r.icon}/><strong>{r.name}</strong>{r.facts&&<span><AtlasIcon name={r.icon} size={13}/> {r.facts}</span>}</>;
    return <article key={r.id} className="cb-history-related">{r.href?<a className="nearby-card" href={atlasLocalHref(r.href)}>{body}</a>:<div className="nearby-card">{body}</div>}{r.photo&&<small className="cb-history-credit"><a href={r.photo.sourceUrl} target="_blank" rel="noreferrer">{r.photo.author} · {r.photo.licence}</a></small>}</article>;
  };
  return <><div className="nearby-grid">{(expanded?items:items.slice(0,6)).map(render)}</div>{items.length>6&&<button type="button" className="venue-read-more" aria-expanded={expanded} onClick={()=>setExpanded(x=>!x)}>{expanded?'Mostra meno':'Mostra tutti ('+items.length+')'} <AtlasIcon name="chevron-right" size={14}/></button>}</>;
}
export const historyLabels:Record<string,string>={first_route:'Apertura di via',route_opening:'Apertura di via',first_summit:'Prima ascensione della cima',first_recorded_summit_ascent_candidate:'Prima ascensione documentata',first_ascent_unspecified:'Prima ascensione da classificare',recorded_ascent_earlier_possible:'Ascensione documentata',first_winter:'Prima invernale',first_free:'Prima in libera',first_solo:'Prima solitaria',first_female:'Prima femminile',first_night:'Prima notturna',ascent:'Ascensione',first_recorded_climb_style_review:'Prima salita di arrampicata'};
export type HistoryEvent={id:string;name:string;date?:string|null;type:string;context?:string;personReferences?:{personId?:string|null;name:string;role:string;mentionId?:string}[]};
export function HistoryTimeline({events}:{events:readonly HistoryEvent[]}){
  const [expanded,setExpanded]=useState(false);
  const ordered=[...new Map(events.map(e=>[e.id,e])).values()].sort((a,b)=>(a.date||'9999').localeCompare(b.date||'9999'));
  return <><ol className="cb-history-timeline">{(expanded?ordered:ordered.slice(0,8)).map(e=><li key={e.id}>
    <span className="cb-history-year"><AtlasIcon name="target" size={16}/> {e.date?.match(/^\d{4}/)?.[0]||'—'}</span><div><a href={historyHref('prime-ascensioni',e.id)}><strong>{e.name}</strong> <AtlasIcon name="chevron-right" size={14}/></a><small>{historyLabels[e.type]||'Evento storico'}{e.context?' · '+e.context:''}</small>{!!e.personReferences?.length&&<p>{e.personReferences.map((p,i)=><span key={(p.personId||p.name)+'-'+i}>{i?' · ':''}{p.personId?<a href={historyHref('alpinisti',p.personId)}>{p.name}</a>:p.name}</span>)}</p>}</div>
  </li>)}</ol>{ordered.length>8&&<button className="venue-read-more" type="button" onClick={()=>setExpanded(x=>!x)} aria-expanded={expanded}>{expanded?'Mostra meno':'Tutta la cronologia ('+ordered.length+')'}</button>}</>;
}
