import {useEffect,useState} from 'react';
import {ADMIN_PAGE_SIZE,adminOverviewHref,readAdminOverview,type AdminResult,type AdminView} from '../lib/editorialAdminOverview';
import {editorialAdminHref} from '../lib/editorialNavigation';
import {AtlasIcon} from './AtlasIcon';
import './editorialAdminOverview.css';

const date=new Intl.DateTimeFormat('it-IT',{dateStyle:'medium',timeZone:'Europe/Rome'});
const number=new Intl.NumberFormat('it-IT');
const countLabel=(n:number,singular:string,plural:string)=>number.format(n)+' '+(n===1?singular:plural);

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
  if(load.status==='loading')return <div className="cb-admin-list-state" role="status"><AtlasIcon name="refresh" size={20}/> Aggiornamento della console…</div>;
  if(load.status==='error')return <div className="cb-admin-list-state" role="alert">
    <AtlasIcon name="info" size={24}/>
    <div><h2>Non riesco a caricare questa sezione</h2><p>Verifica la connessione o che il tuo accesso amministrativo sia ancora attivo.</p>
    <button className="btn btn-light" type="button" onClick={()=>{setLoad({status:'loading'});setAttempt(i=>i+1);}}>Riprova</button></div>
  </div>;
  if(load.status!=='ready')return null;
  const result=load.result;
  if(result.view==='overview')return <div className="cb-admin-dashboard" aria-label="Contatori operativi" role="region">
    <section className="cb-admin-dashboard__inbox" aria-labelledby="admin-inbox-heading">
      <div className="cb-admin-dashboard__inbox-text">
        <p className="cb-admin-dashboard__eyebrow"><AtlasIcon name="anchor" size={17}/> CODA EDITORIALE</p>
        <h2 id="admin-inbox-heading">Richieste di riscatto</h2>
        <p>{result.claims===0?'Non ci sono richieste da esaminare.':
          'Parti dalle richieste più vecchie. Le note e le azioni restano nel dettaglio della singola scheda.'}</p>
        <a className="btn btn-accent" href={adminOverviewHref('claims')}>Apri gestione riscatti <AtlasIcon name="arrow-right" size={16}/></a>
      </div>
      <div className="cb-admin-dashboard__pending"><strong>{number.format(result.claims)}</strong><span>in attesa</span></div>
    </section>
    <section className="cb-admin-dashboard__coverage" aria-labelledby="admin-coverage-heading">
      <h2 id="admin-coverage-heading">Anagrafica editoriale</h2>
      <dl>
        <div><dt>Incarichi attivi</dt><dd>{number.format(result.assignments)}</dd>
          <a href={adminOverviewHref('assignments')}>Vedi incarichi attivi <AtlasIcon name="arrow-right" size={15}/></a>
        </div>
        <div><dt>Schede in anagrafica</dt><dd>{number.format(result.targets)}</dd>
          <a href={editorialAdminHref()}>Apri catalogo <AtlasIcon name="arrow-right" size={15}/></a>
        </div>
      </dl>
      <p>Conteggi delle palestre e sezioni CAI gestibili, non statistiche di traffico.</p>
    </section>
  </div>;
  const isClaims=result.view==='claims', count=countLabel(result.count,isClaims?'richiesta':'incarico',isClaims?'richieste':'incarichi');
  return <section className={'cb-admin-collection '+(isClaims?'cb-admin-collection--claims':'cb-admin-collection--assignments')}
    aria-label={isClaims?'Richieste da esaminare':'Incarichi attivi'}>
    <header className="cb-admin-collection__toolbar">
      <h2>{isClaims?'In attesa di esame':'Assegnazioni attive'}</h2>
      <span>{count}</span>
    </header>
    {result.rows.length>0?<><div className="cb-admin-collection__columns" aria-hidden="true">
      <span>Scheda</span><span>{isClaims?'Ricevuta il':'Assegnata a'}</span>
      {!isClaims&&<span>Durata</span>}<span>Azioni</span>
    </div>
    <ul className="cb-admin-collection__rows">{result.rows.map(row=><li key={row.id}>
      <div className="cb-admin-collection__target">
        <strong>{row.name}</strong><small>{row.kind==='gym'?'Palestra':'CAI'}</small>
      </div>
      {'userId' in row ? <>
        <div className="cb-admin-collection__person">
          <span className="cb-admin-collection__mobile-label">Assegnata a:</span> {row.publicName??'Account senza profilo pubblico'}
          {!row.publicName&&<code className="cb-admin-overview__account">{row.userId}</code>}
        </div>
        <div className="cb-admin-collection__date">
          <small>Dal <time dateTime={row.date}>{date.format(new Date(row.date))}</time></small>
          {row.endsAt&&<small>Fino al <time dateTime={row.endsAt}>{date.format(new Date(row.endsAt))}</time></small>}
        </div>
      </> : <div className="cb-admin-collection__date">
        <small><span className="cb-admin-collection__mobile-label">Ricevuta il </span><time dateTime={row.date}>{date.format(new Date(row.date))}</time></small>
      </div>}
      <a className="cb-admin-collection__link" href={editorialAdminHref(row)+'#incarichi'} aria-label={'Apri riscatti e incarichi per '+row.name}>
        {isClaims?'Esamina':'Apri scheda'} <AtlasIcon name="chevron-right" size={16}/>
      </a>
    </li>)}</ul></>:<div className="cb-admin-list-state">
      <AtlasIcon name={isClaims?'anchor':'quickdraw'} size={25}/>
      <div><h3>{result.count>0?'Nessun risultato in questa pagina':isClaims?'Non ci sono richieste da esaminare.':'Non ci sono incarichi attivi.'}</h3>
      <p>{result.count>0?'La coda è cambiata. Torna indietro per vedere i risultati attuali.':
        isClaims?'Le nuove richieste appariranno qui.':'Gli incarichi confermati nella scheda appariranno qui.'}</p></div>
    </div>}
    {(result.rows.length>0||page>0)&&<footer className="cb-admin-collection__footer">
      <small>{isClaims?'Prima le richieste meno recenti':'Prima gli incarichi più recenti'}</small>
      {(result.count>ADMIN_PAGE_SIZE||page>0)&&<nav aria-label="Pagine dei risultati">
        {page>0&&<button className="btn btn-light" type="button" onClick={()=>changePage(page-1)}>Pagina precedente</button>}
        {(page+1)*ADMIN_PAGE_SIZE<result.count&&
          <button className="btn btn-light" type="button" onClick={()=>changePage(page+1)}>Pagina successiva</button>}
      </nav>}
    </footer>}
  </section>;
}
