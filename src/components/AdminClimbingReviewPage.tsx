/** Private climbing moderation: Supabase RLS is the authorization boundary.
 * Never bundle draft rows into the static public Atlas manifest.
 */
import {useEffect,useState} from 'react';
import {useAuthUser} from '../lib/auth';
import {supabase} from '../lib/api';
import {SiteHeader,SiteFooter} from './SiteChrome';

type ReviewStatus='pending'|'needs_more_data'|'approved'|'rejected'|'published';
type ReviewRow={
  id:string;source_key:string;source_provider:string;source_url:string|null;
  entity_kind:string;proposed_name:string|null;
  source_parent_key:string|null;latitude:number|null;longitude:number|null;
  coordinate_method:string|null;review_status:ReviewStatus;
  review_reasons:string[];confidence:number|null;
  review_note:string|null;created_at:string;source_evidence:unknown;
};
const TABS:{value:ReviewStatus;label:string}[]=[
  {value:'pending',label:'Da verificare'},
  {value:'needs_more_data',label:'Dati insufficienti'},
  {value:'approved',label:'Approvate'},
  {value:'rejected',label:'Scartate'},
  {value:'published',label:'Pubblicate'},
];
const PAGE_SIZE=35;

export function AdminClimbingReviewPage(){
  const user=useAuthUser();
  const [status,setStatus]=useState<ReviewStatus>('pending');
  const [page,setPage]=useState(0);
  const [nonce,setNonce]=useState(0);
  const [rows,setRows]=useState<ReviewRow[]>([]);
  const [busy,setBusy]=useState(false);
  const [saving,setSaving]=useState<string|null>(null);
  const [error,setError]=useState<string|null>(null);
  const [notes,setNotes]=useState<Record<string,string>>({});

  useEffect(()=>{
    if(!user?.isAdmin){setRows([]);return;}
    let active=true;
    setBusy(true);setError(null);
    void Promise.resolve(supabase.from('climbing_review_queue')
      .select('id,source_key,source_provider,source_url,entity_kind,proposed_name,source_parent_key,latitude,longitude,coordinate_method,review_status,review_reasons,confidence,review_note,created_at,source_evidence')
      .eq('review_status',status)
      .order('created_at',{ascending:false})
      .range(page*PAGE_SIZE,(page+1)*PAGE_SIZE-1))
      .then(({data,error:err})=>{
        if(!active)return;
        if(err){setError('Impossibile consultare la coda privata: '+err.message);setRows([]);}
        else setRows((data??[]) as ReviewRow[]);
      }).catch(err=>{
        if(active)setError(err instanceof Error?err.message:'Errore nella consultazione privata.');
      }).finally(()=>{if(active)setBusy(false);});
    return()=>{active=false;};
  },[user?.id,user?.isAdmin,status,page,nonce]);

  const decide=async (item:ReviewRow,next:ReviewStatus)=>{
    if(!user?.isAdmin||saving)return;
    const note=(notes[item.id]??item.review_note??'').trim();
    setSaving(item.id);setError(null);
    try {
      const {data,error:failed}=await supabase.from('climbing_review_queue')
        .update({
          review_status:next,
          review_note:note||null,
          reviewed_by:user.id,
          reviewed_at:new Date().toISOString(),
          updated_at:new Date().toISOString(),
        })
        .eq('id',item.id)
        .eq('review_status',item.review_status)
        .select('id')
        .maybeSingle();
      if(failed)throw failed;
      if(!data)throw new Error('La bozza è stata modificata nel frattempo: ricarica la coda.');
      const {error:auditError}=await supabase.from('climbing_review_events').insert({
        source_key:item.source_key,
        previous_status:item.review_status,
        new_status:next,
        actor_id:user.id,
        note:note||null,
      });
      if(auditError){
        // Never call an unaudited transition "fully successful".
        setError('Decisione salvata, ma registro audit non aggiornato: '+auditError.message);
      }
      setNonce(n=>n+1);
    }catch(err){
      setError(err instanceof Error?err.message:'Aggiornamento non riuscito');
    }finally{setSaving(null);}
  };

  return <div className="info-page ac">
    <SiteHeader sticky/>
    <main className="ac-main" aria-label="Gestione riservata falesie">
      <h1 className="ac-h2">Revisione falesie e vie</h1>
      {!user?.isAdmin?<section className="ac-card">
        <p>Accesso riservato all'amministratore. Accedi con l'account autorizzato.</p>
        <p>Le bozze non sono pubblicate nei file statici del sito.</p>
        <a href="#account">Vai all'accesso</a>
      </section>:<>
        <p>Revisione privata: nomi, coordinate, gerarchie e dubbi di riconciliazione.
          Approvare qui non pubblica automaticamente: la release resta soggetta ai gate di qualità.</p>
        <nav aria-label="Filtri revisione" style={{display:'flex',gap:8,flexWrap:'wrap',marginBlock:16}}>
          {TABS.map(tab=><button key={tab.value} type="button"
            className={'ac-btn '+(status===tab.value?'ink':'soft')}
            aria-pressed={status===tab.value}
            onClick={()=>{setPage(0);setStatus(tab.value);}}>{tab.label}</button>)}
        </nav>
        <p>{busy?'Caricamento in corso…':rows.length+' schede nella pagina'}
          {' · '}<button type="button" className="ac-btn soft"
            onClick={()=>setNonce(n=>n+1)}>Aggiorna</button>
        </p>
        {error&&<p role="alert" className="review-error">{error}</p>}
        {!busy&&!rows.length&&<section className="ac-card">
          Nessuna bozza in questa pagina. La pipeline di importazione deve alimentare
          la coda privata: non significa che i dati siano già stati approvati.
        </section>}
        {rows.map(item=><article key={item.id} className="ac-card" style={{marginBlock:12}}>
          <h2 className="ac-h2">{item.proposed_name||'Senza nome verificato'}</h2>
          <p><strong>{item.entity_kind}</strong> · {item.source_provider} · <code>{item.source_key}</code></p>
          <p><strong>Motivi revisione:</strong> {item.review_reasons.length
            ?item.review_reasons.join(' · '):'Nessun motivo specificato'}</p>
          <p><strong>Padre sorgente:</strong> {item.source_parent_key||'Non verificato'}</p>
          <p><strong>Coordinate:</strong> {item.latitude!=null&&item.longitude!=null
            ?item.latitude.toFixed(6)+', '+item.longitude.toFixed(6)
              +' · '+(item.coordinate_method||'metodo da verificare')
            :'Non disponibili'}</p>
          {item.source_url&&<p><a href={item.source_url} target="_blank"
            rel="noopener noreferrer">Apri la fonte</a></p>}
          {item.confidence!=null&&<p>Confidenza proposta: {Number(item.confidence).toFixed(2)}
            {' · '}Non costituisce una convalida automatica</p>}
          <label style={{display:'block'}}>
            Nota di revisione
            <textarea value={notes[item.id]??item.review_note??''} rows={2}
              onChange={e=>setNotes(old=>({...old,[item.id]:e.target.value}))}
              style={{display:'block',width:'100%',maxWidth:650}}/>
          </label>
          {status!=='published'&&<div style={{display:'flex',gap:8,flexWrap:'wrap',marginTop:12}}>
            <button type="button" className="ac-btn ink" disabled={saving!==null}
              onClick={()=>void decide(item,'approved')}>Approva per il gate</button>
            <button type="button" className="ac-btn soft" disabled={saving!==null}
              onClick={()=>void decide(item,'needs_more_data')}>Rimanda in bozza</button>
            <button type="button" className="ac-btn soft" disabled={saving!==null}
              onClick={()=>void decide(item,'rejected')}>Escludi dal pubblico</button>
          </div>}
        </article>)}
        <div style={{display:'flex',gap:8,marginBlock:18}}>
          <button type="button" className="ac-btn soft" disabled={page===0||busy}
            onClick={()=>setPage(p=>Math.max(0,p-1))}>Precedente</button>
          <span>Pagina {page+1}</span>
          <button type="button" className="ac-btn soft"
            disabled={busy||rows.length<PAGE_SIZE}
            onClick={()=>setPage(p=>p+1)}>Successiva</button>
        </div>
      </>}
    </main>
    <SiteFooter openSourcePill/>
  </div>;
}
