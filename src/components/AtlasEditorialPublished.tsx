import {useAtlasEditorialPublished} from '../lib/atlasEditorialPublished';
import {EditorContentView} from '../lib/editorContentRender';
import {normalizeDescriptionDocument} from '../lib/cmsRichDescription';
import {topoSvgSegments} from '../lib/climbingTopoV2';
import {AtlasIcon} from './AtlasIcon';
const labels:Record<string,string>={related_to:'Collegamento',access_via:'Accesso',located_in:'Località',serves:'Servizio',born_in:'Luogo di nascita',ascension_of:'Ascensione',participant_in:'Partecipazione',ascension_via:'Via di ascensione',first_ascended_by:'Prima ascensione',opened_by:'Apertura'};
const sourceLabel=(type:string,direction:string)=>type==='destination_summit'?(direction==='out'?'Cima principale documentata':'Percorso con questa cima principale'):type==='documented_waypoint'?(direction==='out'?'Luogo documentato lungo la traccia':'Percorso associato e riscontrato lungo la traccia'):type==='source_association'?(direction==='out'?'Luogo associato dalla fonte':'Percorso associato dalla fonte'):null;
const safePath=(p:string)=>/^\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)+\/$/.test(p);
export function AtlasEditorialPublished(){
 const base=import.meta.env.BASE_URL;
 const {category,data:d}=useAtlasEditorialPublished();
 if(!d)return null;
 const links=(d.relations??[]).filter(r=>safePath(r.path));
 const relationRow=(r:(typeof links)[number])=><a key={r.path+':'+r.type+':'+r.direction} href={base+r.path.slice(1)}>
   <span><strong>{r.name}</strong><small>{sourceLabel(r.type,r.direction)??labels[r.type]??'Collegamento documentato'}</small></span>
   <AtlasIcon name="arrow-right" size={18}/>
 </a>;
 // Organization and shelter summaries already render the approved description.
 // Keep other V2 sections here, without duplicating that text.
 const descriptionInSummary=['gym','cai','refuge','bivouac'].includes(category??'');
 let rich:unknown=null;
 if(d.description&&d.document)try{const doc=normalizeDescriptionDocument(d.document);if(doc.description===d.description.trim())rich=doc.document;}catch{}
 return <>
 {d.description&&!descriptionInSummary&&<section className="cbv1-dossier__section"><h2>Descrizione</h2>{rich?<div className="cb-news-rich-body"><EditorContentView value={rich}/></div>:<p>{d.description}</p>}</section>}
 {Object.keys(d.contacts??{}).length>0&&<section className="cbv1-dossier__section"><h2>Recapiti e informazioni aggiornate</h2>{Object.entries(d.contacts).map(([k,v])=><p key={k}>{k==='website_url'&&/^https:\/\/[^\s@]+$/.test(v)?<a href={v}>Sito ufficiale</a>:<>{k==='contact_email'?'Email: ':k==='contact_phone'?'Telefono: ':'Orari: '}{v}</>}</p>)}</section>}
 {(d.photos??[]).filter(p=>/^\/media\/atlas-editorial\/[a-f0-9]{64}\.(jpg|png|webp)$/.test(p.url)).map((p,i)=><section className="cbv1-dossier__section" key={p.url+':'+i}><h2>{p.routes.length?'Foto topo':'Fotografia'}</h2><figure><div style={{position:'relative'}}><img src={base+p.url.slice(1)} alt={p.caption||'Foto della scheda'} loading="lazy" style={{width:'100%',display:'block'}}/>{p.routes.length>0&&<svg viewBox="0 0 1000 1000" preserveAspectRatio="none" style={{position:'absolute',inset:0,width:'100%',height:'100%'}} aria-label="Linee delle vie sulla foto">{p.routes.flatMap(r=>topoSvgSegments(r.points).map((s,j)=><g key={r.path+':'+j}><path d={s.d} stroke="#202020" strokeWidth="9" fill="none"/><path d={s.d} stroke="#f7d563" strokeWidth="5" strokeDasharray={s.dotted?'11 11':undefined} fill="none"/></g>))}</svg>}</div><figcaption>{p.caption} · {p.author} · {p.license==='own-authorized'?'Riproduzione autorizzata':p.license}</figcaption></figure>{p.routes.map(r=>safePath(r.path)&&<a key={r.path} href={base+r.path.slice(1)}>{r.name} </a>)}{p.routes.length>0&&<small>Tracciati sulla fotografia, non rilievi GPS né verifica della sicurezza.</small>}</section>)}
 {links.length>0&&<section className="cbv1-dossier__section">
  <h2>Esplora i collegamenti</h2>
  <nav className="cbv1-dossier__related" aria-label="Schede dell'Atlante collegate">
   <span className="cbv1-dossier__eyebrow">CONNESSIONI DOCUMENTATE</span>
   {links.slice(0,8).map(relationRow)}
   {links.length>8&&<details className="cbv1-dossier__related-more">
    <summary>Mostra altri {links.length-8} collegamenti</summary>
    {links.slice(8).map(relationRow)}
   </details>}
  </nav>
 </section>}
 </>;
}
