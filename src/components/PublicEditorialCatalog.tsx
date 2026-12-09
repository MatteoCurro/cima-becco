import {useEffect,useMemo,useState} from 'react';
import {EDITORIAL_CATALOG_CATEGORIES,catalogMatches,type EditorialCatalogCategory} from '../lib/editorialCatalogRegistry.mjs';
import {readPublicEditorialCatalog,readVisibleEditorialTargets,readPublicCatalogQuery,publicCatalogHref,type PublicEditorialRow,type PublicCatalogStatus} from '../lib/editorialPublicCatalog';
import {AtlasIcon} from './AtlasIcon';
const PAGE_SIZE=30;
const fmt=(n:number)=>n.toLocaleString('it-IT');

export function PublicEditorialCatalog({category}:{category:EditorialCatalogCategory}){
  const initial=readPublicCatalogQuery(window.location.search);
  const [term,setTerm]=useState(initial.term),[page,setPage]=useState(initial.page),[status,setStatus]=useState(initial.status);
  const [rows,setRows]=useState<PublicEditorialRow[]|null>(null);
  const [error,setError]=useState(false),[retry,setRetry]=useState(0);
  const [editable,setEditable]=useState<{rows:PublicEditorialRow[];links:Map<string,string>}|null>(null);
  const [permissionError,setPermissionError]=useState(false);
  useEffect(()=>{
    const c=new AbortController();setError(false);
    void readPublicEditorialCatalog(c.signal).then(result=>{
      if(!c.signal.aborted)setRows(result.filter(row=>row.category===category));
    }).catch(()=>{if(!c.signal.aborted)setError(true)});
    return()=>c.abort();
  },[category,retry]);
  const filtered=useMemo(()=>rows?.filter(row=>(status==='all'||(status==='archive')===row.archive)&&catalogMatches(row,term))??[],[rows,term,status]);
  const currentPage=Math.min(page,Math.max(0,Math.ceil(filtered.length/PAGE_SIZE)-1));
  const visible=useMemo(()=>filtered.slice(currentPage*PAGE_SIZE,(currentPage+1)*PAGE_SIZE),[filtered,currentPage]);
  useEffect(()=>{
    if(!rows)return;
    const c=new AbortController();setPermissionError(false);
    void readVisibleEditorialTargets(category,visible,c.signal).then(links=>{
      if(!c.signal.aborted)setEditable({rows:visible,links});
    }).catch(()=>{if(!c.signal.aborted)setPermissionError(true)});
    return()=>c.abort();
  },[category,visible,rows,retry]);
  function navigate(query:string,nextPage:number,nextStatus:PublicCatalogStatus=status){
    setTerm(query);setPage(nextPage);setStatus(nextStatus);
    const recovery=new URLSearchParams(window.location.search).get('anteprima')==='off';
    window.history.replaceState(null,'',publicCatalogHref(category,query,nextPage,nextStatus)+(recovery?'&anteprima=off':''));
  }
  const links=editable?.rows===visible?editable.links:null;
  const categoryInfo=EDITORIAL_CATALOG_CATEGORIES[category];
  return <section aria-label={'Catalogo '+categoryInfo.label}>
    <div className="cb-editorial-catalog__metrics">
      <div><small>Schede consultabili</small><strong>{rows===null?'—':fmt(rows.filter(row=>!row.archive).length)}</strong></div>
      <div><small>Archivio</small><strong>{rows===null?'—':fmt(rows.filter(row=>row.archive).length)}</strong></div>
    </div>
    <div className="cb-editorial-catalog__filters">
      <label>Cerca per nome o località <input value={term} onChange={event=>navigate(event.target.value,0)} maxLength={100} placeholder="Cerca una scheda o un territorio…"/></label>
      <label>Stato <select value={status} onChange={event=>navigate(term,0,event.target.value as PublicCatalogStatus)}>
        <option value="all">Tutte</option><option value="current">Schede</option><option value="archive">Archivio</option>
      </select></label>
      {(term||status!=='all')&&<button className="btn btn-light" type="button" onClick={()=>navigate('',0,'all')}>Azzera</button>}
    </div>
    {error?<p role="alert">Catalogo non disponibile. <button className="btn btn-light" onClick={()=>setRetry(n=>n+1)}>Riprova</button></p>:rows===null?<p role="status">Caricamento…</p>:<>
      {permissionError&&<p role="alert">Modifica temporaneamente non disponibile. <button className="btn btn-light" onClick={()=>setRetry(n=>n+1)}>Riprova</button></p>}
      <ul className="cb-editorial-catalog__list">
        {visible.map(row=>{
          const edit=links?.get(row.path);
          const href=import.meta.env.BASE_URL+row.path.slice(1);
          return <li key={row.path}>
            <div className="cb-editorial-catalog__identity">
              <AtlasIcon name={categoryInfo.icon} size={19}/>
              <div><strong>{row.name}</strong>{row.territory&&<small>{row.territory}</small>}<small>{row.archive?'Archivio':edit?'Modificabile':links?'Consultazione':'Scheda consultabile'}</small></div>
            </div>
            <a href={href} target="_blank" rel="noopener noreferrer">Apri scheda</a>
            {edit&&<a className="btn btn-light" href={edit+'&'+new URLSearchParams({q:term,pagina:String(currentPage+1),stato:status})}>Modifica</a>}
          </li>;
        })}
      </ul>
      {!filtered.length&&<p>Nessun risultato.</p>}
      <nav className="cb-editorial-workspace__bar" aria-label="Pagine del catalogo editoriale">
        <small>{fmt(filtered.length)} risultati</small>
        {currentPage>0&&<button className="btn btn-light" onClick={()=>navigate(term,currentPage-1)}>Precedente</button>}
        {(currentPage+1)*PAGE_SIZE<filtered.length&&<button className="btn btn-light" onClick={()=>navigate(term,currentPage+1)}>Successiva</button>}
      </nav>
    </>}
  </section>;
}
