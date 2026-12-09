import {useEffect,useState} from 'react';
import {editorialShard} from '../lib/atlasEditorialShard.mjs';
import {editorialCatalogCategory} from '../lib/editorialCatalogRegistry.mjs';
import {EditorContentView} from '../lib/editorContentRender';
import {normalizeDescriptionDocument} from '../lib/cmsRichDescription';
import {topoSvgSegments,type TopoPointV2} from '../lib/climbingTopoV2';
type Photo={url:string;author:string;license:string;caption:string;role:string;routes:{name:string;path:string;points:TopoPointV2[];displayOrder:number}[]};
type RecordV2={description:string|null;document?:unknown;contacts:Record<string,string>;photos:Photo[];relations:{type:string;direction:string;name:string;path:string}[]};
const labels:Record<string,string>={related_to:'Collegamento',access_via:'Accesso',located_in:'Località',serves:'Servizio',born_in:'Luogo di nascita',ascension_of:'Ascensione',participant_in:'Partecipazione',ascension_via:'Via di ascensione',first_ascended_by:'Prima ascensione',opened_by:'Apertura'};
const safePath=(p:string)=>/^\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)+\/$/.test(p);
const cache=new Map<string,Promise<Record<string,RecordV2>>>();
function read(path:string){
 const key=editorialShard(path);let pending=cache.get(key);
 if(!pending){pending=fetch(import.meta.env.BASE_URL+'data/atlas/editorial-v2/'+key+'.json').then(async r=>{if(!r.ok)return {};const d=await r.json();return d.schema==='cimabecco.editorial-public.v2'&&d.rows&&typeof d.rows==='object'?d.rows:{};}).catch(()=>({}));cache.set(key,pending);}
 return pending;
}
export function AtlasEditorialPublished(){
 const base=import.meta.env.BASE_URL,pathname=window.location.pathname;
 const path=pathname.startsWith(base)?'/'+pathname.slice(base.length).replace(/\/+$/,'')+'/':'';
 const [snapshot,setSnapshot]=useState<{path:string;data:RecordV2}|null>(null);
 useEffect(()=>{let active=true;if(safePath(path)&&editorialCatalogCategory(path))void read(path).then(rows=>{if(active&&rows[path])setSnapshot({path,data:rows[path]});});return()=>{active=false;};},[path]);
 if(!snapshot||snapshot.path!==path)return null;
 const d=snapshot.data;let rich:unknown=null;
 if(d.description&&d.document)try{const doc=normalizeDescriptionDocument(d.document);if(doc.description===d.description.trim())rich=doc.document;}catch{}
 return <>
 {d.description&&<section className="cbv1-dossier__section"><h2>Nota redazionale</h2>{rich?<div className="cb-news-rich-body"><EditorContentView value={rich}/></div>:<p>{d.description}</p>}</section>}
 {Object.keys(d.contacts??{}).length>0&&<section className="cbv1-dossier__section"><h2>Recapiti e informazioni aggiornate</h2>{Object.entries(d.contacts).map(([k,v])=><p key={k}>{k==='website_url'&&/^https:\/\/[^\s@]+$/.test(v)?<a href={v}>Sito ufficiale</a>:<>{k==='contact_email'?'Email: ':k==='contact_phone'?'Telefono: ':'Orari: '}{v}</>}</p>)}</section>}
 {(d.photos??[]).filter(p=>/^\/media\/atlas-editorial\/[a-f0-9]{64}\.(jpg|png|webp)$/.test(p.url)).map((p,i)=><section className="cbv1-dossier__section" key={p.url+':'+i}><h2>{p.routes.length?'Foto topo':'Fotografia'}</h2><figure><div style={{position:'relative'}}><img src={base+p.url.slice(1)} alt={p.caption||'Foto della scheda'} loading="lazy" style={{width:'100%',display:'block'}}/>{p.routes.length>0&&<svg viewBox="0 0 1000 1000" preserveAspectRatio="none" style={{position:'absolute',inset:0,width:'100%',height:'100%'}} aria-label="Linee delle vie sulla foto">{p.routes.flatMap(r=>topoSvgSegments(r.points).map((s,j)=><g key={r.path+':'+j}><path d={s.d} stroke="#202020" strokeWidth="9" fill="none"/><path d={s.d} stroke="#f7d563" strokeWidth="5" strokeDasharray={s.dotted?'11 11':undefined} fill="none"/></g>))}</svg>}</div><figcaption>{p.caption} · {p.author} · {p.license==='own-authorized'?'Riproduzione autorizzata':p.license}</figcaption></figure>{p.routes.map(r=>safePath(r.path)&&<a key={r.path} href={base+r.path.slice(1)}>{r.name} </a>)}{p.routes.length>0&&<small>Tracciati sulla fotografia, non rilievi GPS né verifica della sicurezza.</small>}</section>)}
 {(d.relations??[]).length>0&&<section className="cbv1-dossier__section"><h2>Collegamenti editoriali</h2><ul>{d.relations.filter(r=>safePath(r.path)).map(r=><li key={r.path+':'+r.type+':'+r.direction}><a href={base+r.path.slice(1)}>{r.name}</a> · {labels[r.type]??'Collegamento'}</li>)}</ul></section>}
 </>;
}
