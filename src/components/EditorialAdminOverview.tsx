import {useEffect,useState} from 'react';
import {ADMIN_PAGE_SIZE,adminOverviewHref,readAdminOverview,type AdminResult,type AdminView} from '../lib/editorialAdminOverview';
import {editorialAdminHref} from '../lib/editorialNavigation';
import './editorialAdminOverview.css';

const date=new Intl.DateTimeFormat('it-IT',{dateStyle:'medium',timeZone:'Europe/Rome'});
const number=new Intl.NumberFormat('it-IT');

type Load={status:'loading'|'error'}|{status:'ready';result:AdminResult};
export function EditorialAdminOverview({accountId,view}:{accountId:string;view:AdminView}){
  const [page,setPage]=useState(0),[attempt,setAttempt]=useState(0);
  const [load,setLoad]=useState<Load>({status:'loading'});
  useEffect(()=>{
    const controller=new AbortController();
    void readAdminOverview(accountId,view,page,controller.signal).then(result=>{
      if(!controller.signal.aborted)setLoad({status:'ready',result});
    }).catch(()=>{
      if(!controller.signal.aborted)setLoad({status:'error'});
    });
    return()=>controller.abort();
  },[accountId,view,page,attempt]);

  function changePage(next:number){setLoad({status:'loading'});setPage(next);}
  if(load.status==='loading')return <p role="status">Caricamento…</p>;
  if(load.status==='error')return <div className="cb-editorial-workspace__panel">
    <p role="alert">Dati amministrativi non disponibili. Verifica di essere ancora connesso come amministratore.</p>
    <button className="btn btn-light" type="button" onClick={()=>{setLoad({status:'loading'});setAttempt(i=>i+1);}}>Riprova</button>
  </div>;
  if(load.status!=='ready')return null;
  const result=load.result;
  if(result.view==='overview')return <section className="cb-editorial-workspace__panel" aria-label="Contatori operativi">
    <p>Situazione di palestre e sezioni CAI nell’anagrafica editoriale. Non sono statistiche di traffico del sito.</p>
    <dl className="cb-admin-overview__stats">
      <div><dt>Richieste di riscatto da esaminare</dt><dd>{number.format(result.claims)}</dd></div>
      <div><dt>Incarichi attivi</dt><dd>{number.format(result.managers+result.editors)}</dd>
        <small>Gestori: {number.format(result.managers)} · Redattori: {number.format(result.editors)}</small></div>
      <div><dt>Schede in anagrafica</dt><dd>{number.format(result.targets)}</dd></div>
    </dl>
    <div className="cb-editorial-workspace__bar">
      <a className="btn btn-accent" href={adminOverviewHref('claims')}>Apri richieste di riscatto</a>
      <a className="btn btn-light" href={adminOverviewHref('assignments')}>Vedi incarichi attivi</a>
    </div>
  </section>;
  const isClaims=result.view==='claims';
  return <section className="cb-editorial-workspace__panel" aria-label={isClaims?'Richieste da esaminare':'Incarichi attivi'}>
    <p>{isClaims?'Richieste in attesa, dalla più vecchia. Per leggere la richiesta e decidere, apri la scheda.'
      :'Gestori e redattori assegnati alle schede attive. Il profilo privato non viene mostrato: per distinguerlo è indicato il codice dell’account.'}</p>
    {result.count===0?<p>{isClaims?'Non ci sono richieste da esaminare.':'Non ci sono incarichi attivi.'}</p>:<>
      <p>{number.format(result.count)} {isClaims?'richieste':'incarichi'}</p>
      <ul className="cb-admin-overview__list">{result.rows.map(row=><li key={row.id}>
        <strong>{row.name}</strong>
        <small>{row.kind==='gym'?'Palestra':'CAI'} · {isClaims?'Richiesta del':'Incarico dal'} <time dateTime={row.date}>{date.format(new Date(row.date))}</time></small>
        {'role' in row&&<>
          <span>{row.role==='manager'?'Gestore':'Redattore'} · {row.publicName??'Account privato o senza profilo pubblico'}</span>
          {!row.publicName&&<code className="cb-admin-overview__account">{row.userId}</code>}
          {row.endsAt&&<small>Scade il <time dateTime={row.endsAt}>{date.format(new Date(row.endsAt))}</time></small>}
        </>}
        <a className="btn btn-light" href={editorialAdminHref(row)+'#incarichi'} aria-label={'Apri riscatti e incarichi per '+row.name}>Apri scheda</a>
      </li>)}</ul>
      <nav className="cb-editorial-workspace__bar" aria-label="Pagine dei risultati">
        {page>0&&<button className="btn btn-light" type="button" onClick={()=>changePage(page-1)}>Pagina precedente</button>}
        {(page+1)*ADMIN_PAGE_SIZE<result.count&&
          <button className="btn btn-light" type="button" onClick={()=>changePage(page+1)}>Pagina successiva</button>}
      </nav>
    </>}
  </section>;
}
