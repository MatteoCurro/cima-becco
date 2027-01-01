import type {ReactNode} from 'react';
import {useAtlasEditorialPublished} from '../lib/atlasEditorialPublished';
import {EditorContentView} from '../lib/editorContentRender';
import {normalizeDescriptionDocument} from '../lib/cmsRichDescription';
import {topoSvgSegments} from '../lib/climbingTopoV2';
import {AtlasRelated} from './AtlasRelated';
const safePath=(p:string)=>/^\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)+\/$/.test(p);
/** Canonical published description rendered in the dossier's introductory slot.
 * Existing rich documents are rendered only if their plain projection agrees. */
export function AtlasEditorialIntro({category,fallback,className}:{category:'village'|'climbing'|'person'|'summit';fallback:ReactNode;className?:string}){
 const {data}=useAtlasEditorialPublished(category);
 if(!data?.description?.trim())return <>{fallback}</>;
 if(data.document)try{
  const doc=normalizeDescriptionDocument(data.document);
  if(doc.description===data.description.trim()&&doc.document)
   return <div className={['cb-news-rich-body',className].filter(Boolean).join(' ')}><EditorContentView value={doc.document}/></div>;
 }catch{/* Plain projection is authoritative. */}
 if(category==='summit')return <>{data.description.split(/\r?\n\s*\r?\n/).map((text,index)=><p key={index} className={className}>{text}</p>)}</>;
 return <p className={className}>{data.description}</p>;
}
export function AtlasEditorialPublished({coverInHero,editorialDescriptionInBody}:{coverInHero?:string;editorialDescriptionInBody?:boolean}={}){
 const base=import.meta.env.BASE_URL;
 const {category,path,data:d}=useAtlasEditorialPublished();
 if(!d)return <AtlasRelated/>;
 const links=(d.relations??[]).filter(r=>safePath(r.path)).map(r=>({p:r.path,n:r.name,t:r.type,d:r.direction,k:r.kind??'',i:r.image,a:r.territory,g:r.geometryPath}));
 // Organization and shelter summaries already render the approved description.
 // Keep other V2 sections here, without duplicating that text.
 const descriptionInSummary=['gym','cai','refuge','bivouac','village','climbing','person','summit'].includes(category??'')||
  (category==='ferrata'&&/^\/ferrate\/[a-z0-9-]+\/$/.test(path));
 let rich:unknown=null;
 if(d.description&&d.document)try{const doc=normalizeDescriptionDocument(d.document);if(doc.description===d.description.trim())rich=doc.document;}catch{ /* Keep the approved plain-text description. */ }
 return <>
 {d.description&&!descriptionInSummary&&!editorialDescriptionInBody&&<section className="cbv1-dossier__section"><h2>Descrizione</h2>{rich?<div className="cb-news-rich-body"><EditorContentView value={rich}/></div>:<p>{d.description}</p>}</section>}
 {Object.keys(d.contacts??{}).length>0&&<section className="cbv1-dossier__section"><h2>Recapiti e informazioni aggiornate</h2>{Object.entries(d.contacts).map(([k,v])=><p key={k}>{k==='website_url'&&/^https:\/\/[^\s@]+$/.test(v)?<a href={v}>Sito ufficiale</a>:<>{k==='contact_email'?'Email: ':k==='contact_phone'?'Telefono: ':'Orari: '}{v}</>}</p>)}</section>}
 {(d.photos??[]).filter(p=>/^\/media\/atlas-editorial\/[a-f0-9]{64}\.(jpg|png|webp)$/.test(p.url)&&!(p.url===coverInHero&&p.routes.length===0)).map((p,i)=><section className="cbv1-dossier__section" key={p.url+':'+i}><h2>{p.routes.length?'Foto topo':'Fotografia'}</h2><figure><div style={{position:'relative'}}><img src={base+p.url.slice(1)} alt={p.caption||'Foto della scheda'} loading="lazy" style={{width:'100%',display:'block'}}/>{p.routes.length>0&&<svg viewBox="0 0 1000 1000" preserveAspectRatio="none" style={{position:'absolute',inset:0,width:'100%',height:'100%'}} aria-label="Linee delle vie sulla foto">{p.routes.flatMap(r=>topoSvgSegments(r.points).map((s,j)=><g key={r.path+':'+j}><path d={s.d} stroke="#202020" strokeWidth="9" fill="none"/><path d={s.d} stroke="#f7d563" strokeWidth="5" strokeDasharray={s.dotted?'11 11':undefined} fill="none"/></g>))}</svg>}</div>{p.caption&&<figcaption>{p.caption}</figcaption>}</figure>{p.routes.map(r=>safePath(r.path)&&<a key={r.path} href={base+r.path.slice(1)}>{r.name} </a>)}</section>)}
 <AtlasRelated editorial={links}/>
 </>;
}
