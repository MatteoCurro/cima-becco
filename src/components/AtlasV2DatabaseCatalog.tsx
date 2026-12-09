import {useEffect,useState} from 'react';
import {readDatabaseCatalog,type CatalogRecord} from '../lib/atlasV2Workspace';
import {readPublicCatalogQuery,publicCatalogHref} from '../lib/editorialPublicCatalog';
import {EDITORIAL_CATALOG_CATEGORIES,type EditorialCatalogCategory} from '../lib/editorialCatalogRegistry.mjs';
import {genericEditorialHref} from '../lib/canonicalAtlasCms';
import {editorialAdminHref} from '../lib/editorialNavigation';
import {AtlasIcon} from './AtlasIcon';
function editHref(row:CatalogRecord){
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
 useEffect(()=>{const abort=new AbortController();setResult(null);setError(false);
 const timer=window.setTimeout(()=>void readDatabaseCatalog(category,term,page,abort.signal).then(data=>{if(!abort.signal.aborted)setResult(data)}).catch(()=>{if(!abort.signal.aborted)setError(true)}),150);
 return()=>{window.clearTimeout(timer);abort.abort()};
 },[category,term,page,retry]);
 function navigate(q:string,p:number){setTerm(q);setPage(p);window.history.replaceState(null,'',publicCatalogHref(category,q,p,'current')+'&anteprima=v2');}
 return <section aria-label={'Catalogo '+info.label}>
 <div className="cb-editorial-catalog__metrics"><div><small>{category==='climbing'?'Falesie (radici)':'Schede nel database'}</small><strong>{result?.total.toLocaleString('it-IT')??'—'}</strong></div></div>
 <p>{category==='climbing'?'Apri una falesia per consultare i settori e le vie nel loro contesto.':'Catalogo canonico letto direttamente dal database.'} L’archivio non riconciliato rimane nel CMS precedente.</p>
 <div className="cb-editorial-catalog__filters"><label>Cerca per nome o località<input type="search" value={term} maxLength={100} onChange={e=>navigate(e.target.value,0)}/></label>{term&&<button className="btn btn-light" onClick={()=>navigate('',0)}>Azzera</button>}</div>
 {error?<p role="alert">Database non disponibile. <button className="btn btn-light" onClick={()=>setRetry(n=>n+1)}>Riprova</button></p>:!result?<p role="status">Caricamento…</p>:<>
 <ul className="cb-editorial-catalog__list">{result.rows.map(row=>{const edit=editHref(row);return <li key={row.entity_id}><div className="cb-editorial-catalog__identity"><AtlasIcon name={info.icon} size={20}/><div><strong>{row.display_name}</strong>{row.territory&&<small>{row.territory}</small>}{category==='climbing'&&<small>{row.children} elementi diretti</small>}</div></div>{edit&&<a className="btn btn-light" href={edit+'&'+new URLSearchParams({q:term,pagina:String(page+1)})}>{category==='climbing'?'Apri falesia':'Apri editor'}</a>}<a href={row.path} target="_blank" rel="noopener noreferrer">Scheda pubblica</a></li>})}</ul>
 {!result.rows.length&&<p>Nessun risultato.</p>}
 <nav className="cb-editorial-workspace__bar" aria-label="Pagine"><button className="btn btn-light" disabled={page===0} onClick={()=>navigate(term,page-1)}>Precedente</button><small>{page+1}/{Math.max(1,Math.ceil(result.total/30))}</small><button className="btn btn-light" disabled={(page+1)*30>=result.total} onClick={()=>navigate(term,page+1)}>Successiva</button></nav>
 </>}
 </section>;
}
