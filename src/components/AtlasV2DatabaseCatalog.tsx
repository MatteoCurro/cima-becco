import {useEffect,useState} from 'react';
import {readDatabaseCatalog,readTrailReview,readTrailReviewFilter,TRAIL_REVIEW_CLASSES,type CatalogRecord,type TrailReviewClass,type TrailReviewFilter,type TrailReviewRow} from '../lib/atlasV2Workspace';
import {readPublicCatalogQuery,publicCatalogHref} from '../lib/editorialPublicCatalog';
import {EDITORIAL_CATALOG_CATEGORIES,type EditorialCatalogCategory} from '../lib/editorialCatalogRegistry.mjs';
import {genericEditorialHref} from '../lib/canonicalAtlasCms';
import {editorialAdminHref} from '../lib/editorialNavigation';
import {AtlasIcon} from './AtlasIcon';
import {DraftCreateForm} from './AtlasV2DraftCreateForm';
import {draftHref,type DraftKind} from '../lib/atlasV2Drafts';
function editHref(row:CatalogRecord){
 if(row.publication_state==='draft')return draftHref(row.entity_id);
 try{
 const k=row.kind;
 const href=k==='gym'||k==='cai'||k==='refuge'||k==='bivouac'?editorialAdminHref({kind:k,atlasId:row.atlas_id}):genericEditorialHref({kind:k,id:row.atlas_id});
 return href+'&anteprima=v2';
 }catch{return null;}
}
export function AtlasV2DatabaseCatalog({category}:{category:EditorialCatalogCategory}){
 const initial=readPublicCatalogQuery(window.location.search);
 const [term,setTerm]=useState(initial.term),[page,setPage]=useState(initial.page),[retry,setRetry]=useState(0),[result,setResult]=useState<{total:number;rows:CatalogRecord[]}|null>(null),[error,setError]=useState(false);
 const info=EDITORIAL_CATALOG_CATEGORIES[category];
 const [filter,setFilter]=useState<TrailReviewFilter>(()=>readTrailReviewFilter(new URLSearchParams(window.location.search).get('classe')));
 const [counts,setCounts]=useState<Partial<Record<TrailReviewClass,number>>>({});
 const trail=category==='trail';
 const createKinds:DraftKind[]=category==='climbing'?['climbing_crag']:category==='summit'?['summit']:category==='lake'?['lake']:category==='pass'?['pass']:category==='village'?['settlement','municipality']:category==='refuge'?['refuge']:category==='bivouac'?['bivouac']:category==='trail'?['trail']:category==='ferrata'?['ferrata']:category==='trek'?['trekking']:[];
 useEffect(()=>{const abort=new AbortController();setResult(null);setError(false);
 const timer=window.setTimeout(()=>void (trail?readTrailReview(filter,term,page,abort.signal):readDatabaseCatalog(category,term,page,abort.signal)).then(data=>{if(!abort.signal.aborted){setResult(data);if(trail&&'counts' in data)setCounts(data.counts as Partial<Record<TrailReviewClass,number>>);}}).catch(()=>{if(!abort.signal.aborted)setError(true)}),150);
 return()=>{window.clearTimeout(timer);abort.abort()};
 },[category,term,page,retry,filter,trail]);
 function navigate(q:string,p:number,f:TrailReviewFilter=filter){setTerm(q);setPage(p);setFilter(f);window.history.replaceState(null,'',publicCatalogHref(category,q,p,'current')+'&anteprima=v2'+(trail?'&classe='+encodeURIComponent(f):''));}
 return <section aria-label={'Catalogo '+info.label}>
 {createKinds.length>0&&<DraftCreateForm kinds={createKinds} onCreated={r=>window.location.assign(draftHref(r.entity_id))}/>}
 <div className="cb-editorial-catalog__metrics"><div><small>{category==='climbing'?'Falesie (radici)':trail?'Risultati classificazione':'Schede nel database'}</small><strong>{result?.total.toLocaleString('it-IT')??'—'}</strong></div></div>
 <p>{category==='climbing'?'Apri una falesia per consultare i settori e le vie nel loro contesto.':'Catalogo canonico letto direttamente dal database.'} L’archivio non riconciliato rimane consultabile. <a href={publicCatalogHref(category,term,0,'all')+'&anteprima=off'}>Visualizza anche le schede non ancora riconciliate</a>.</p>
 {trail&&<><p>Classificazione preliminare, non autorizzazione alla pubblicazione. Gli originali rimangono invariati; un anello dichiarato non certifica continuità, accessibilità o sicurezza.</p><div className="cb-editorial-catalog__filters"><label>Classificazione <select value={filter} onChange={e=>navigate(term,0,readTrailReviewFilter(e.target.value))}><option value="priority">Candidati da approfondire ({Object.entries(counts).filter(([k])=>k!=='network_review').reduce((n,[,v])=>n+(v??0),0).toLocaleString('it-IT')})</option><option value="all">Tutti i sentieri ({Object.values(counts).reduce((n,v)=>n+(v??0),0).toLocaleString('it-IT')})</option>{Object.entries(TRAIL_REVIEW_CLASSES).map(([k,label])=><option key={k} value={k}>{label} ({(counts[k as TrailReviewClass]??0).toLocaleString('it-IT')})</option>)}</select></label></div></>}
 <div className="cb-editorial-catalog__filters"><label>Cerca per nome o località<input type="search" value={term} maxLength={100} onChange={e=>navigate(e.target.value,0)}/></label>{term&&<button className="btn btn-light" onClick={()=>navigate('',0)}>Azzera</button>}</div>
 {error?<p role="alert">Database non disponibile. <button className="btn btn-light" onClick={()=>setRetry(n=>n+1)}>Riprova</button></p>:!result?<p role="status">Caricamento…</p>:<>
 <ul className="cb-editorial-catalog__list">{result.rows.map(row=>{const edit=editHref(row);const audit=trail?row as TrailReviewRow:null;return <li key={row.entity_id}><div className="cb-editorial-catalog__identity"><AtlasIcon name={info.icon} size={20}/><div><strong>{row.display_name}</strong>{row.territory&&<small>{row.territory}</small>}{(category==='climbing'||category==='trek'&&row.children>0)&&<small>{row.children} {category==='trek'?'tappe e varianti':'elementi diretti'}</small>}{audit&&<><small>{TRAIL_REVIEW_CLASSES[audit.review_class]} · {(audit.distance_m/1000).toLocaleString('it-IT',{maximumFractionDigits:2})} km</small><small>{audit.gain_m===null?'Dislivello da verificare':audit.gain_m.toLocaleString('it-IT')+' m D+ dichiarati'} · {audit.editorial_status==='stale_review'?'Fonte cambiata dopo revisione':audit.editorial_status==='unreviewed'?'Non revisionato':audit.editorial_status}</small>{audit.source_url&&/^https:\/\//.test(audit.source_url)&&<a href={audit.source_url} target="_blank" rel="noopener noreferrer">Fonte</a>}</>}</div></div>{edit&&<a className="btn btn-light" href={edit+'&'+new URLSearchParams({q:term,pagina:String(page+1),...(trail?{classe:filter}:{})})}>{category==='climbing'?'Apri falesia':'Apri editor'}</a>}{row.publication_state==='draft'?<small>Bozza privata</small>:<a href={row.path} target="_blank" rel="noopener noreferrer">Scheda pubblica</a>}</li>})}</ul>
 {!result.rows.length&&<p>Nessun risultato.</p>}
 <nav className="cb-editorial-workspace__bar" aria-label="Pagine"><button className="btn btn-light" disabled={page===0} onClick={()=>navigate(term,page-1)}>Precedente</button><small>{page+1}/{Math.max(1,Math.ceil(result.total/30))}</small><button className="btn btn-light" disabled={(page+1)*30>=result.total} onClick={()=>navigate(term,page+1)}>Successiva</button></nav>
 </>}
 </section>;
}
