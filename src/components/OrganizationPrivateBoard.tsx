import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useAuthUser } from '../lib/auth';
import { boardDraftAssignment, EMPTY_BOARD_FORM, prepareBoardDraft, PRIVATE_ORG_BOARD_READY,
  saveBoardDraft, type BoardForm, type BoardScope } from '../lib/privateOrganizationBoard';
import './organizationClaimRequest.css';
import './organizationPrivateBoard.css';

export function OrganizationPrivateBoard({enabled=false,...scope}:BoardScope&{enabled?:boolean}) {
  if(!enabled||!PRIVATE_ORG_BOARD_READY)return null;
  return <ScopedAccount {...scope}/>;
}
function ScopedAccount(scope:BoardScope) {
  const account=useAuthUser();
  if(!account)return null;
  return <BoardEditor {...scope} key={`${account.id}:${scope.kind}:${scope.atlasId}`}/>;
}
function BoardEditor({kind,atlasId}:BoardScope) {
  const [assignment,setAssignment]=useState<string|null>(null);
  const [opened,setOpened]=useState(false);
  const [form,setForm]=useState(EMPTY_BOARD_FORM);
  const [busy,setBusy]=useState(false);
  const [retry,setRetry]=useState(false);
  const [notice,setNotice]=useState<{type:'status'|'alert';value:string}|null>(null);
  const controller=useRef<AbortController|null>(null);
  const inFlight=useRef(false);
  const attempt=useRef<{id:string;draft:ReturnType<typeof prepareBoardDraft>}|null>(null);
  useEffect(()=>{
    const next=new AbortController();
    controller.current=next;
    void boardDraftAssignment({kind,atlasId},next.signal).then(result=>{
      if(!next.signal.aborted)setAssignment(result);
    }).catch(()=>{ /* Unknown or unavailable stays closed. */ });
    return ()=>{next.abort();controller.current=null;};
  },[kind,atlasId]);

  function change<K extends keyof BoardForm>(key:K,value:BoardForm[K]){
    setForm(prev=>({...prev,[key]:value}));
  }

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const active=controller.current;
    if(!assignment||!active||inFlight.current)return;
    try{
      if(!attempt.current)attempt.current={id:crypto.randomUUID(),draft:prepareBoardDraft(form)};
    }catch(error){setNotice({type:'alert',value:error instanceof Error?error.message:'Controlla i dati.'});return;}
    const current=attempt.current;
    inFlight.current=true;setBusy(true);setNotice(null);
    try{
      const answer=await saveBoardDraft({kind,atlasId},assignment,current.draft,current.id,active.signal);
      if(active.signal.aborted)return;
      if(answer.status==='saved') {
        setNotice({type:'status',value:'Bozza privata salvata. Nulla è stato pubblicato.'});
        setForm(EMPTY_BOARD_FORM);attempt.current=null;setRetry(false);setOpened(false);
      }else if(answer.status==='denied'||answer.status==='stale'){
        setAssignment(null);
        setNotice({type:'alert',value:'L’incarico non è più confermato per questa scheda. Nessun nuovo salvataggio.'});
      }else if(answer.status==='invalid'){
        attempt.current=null;setRetry(false);
        setNotice({type:'alert',value:'Bozza rifiutata. Verifica i dati e le sessioni; il testo resta nel modulo.'});
      }else{
        setRetry(true);
        setNotice({type:'alert',value:'Salvataggio non confermato. Riprova sullo stesso tentativo per verificare la bozza, senza duplicarla.'});
      }
    }catch{
      if(!active.signal.aborted){
        setRetry(true);setNotice({type:'alert',value:'Salvataggio non confermato. Riprova: useremo lo stesso tentativo senza duplicarla.'});
      }
    }finally{
      inFlight.current=false;
      if(!active.signal.aborted)setBusy(false);
    }
  }

  if(!assignment)return notice?<p role={notice.type}>{notice.value}</p>:null;
  return <section className="cb-organization-claim cb-private-board" aria-label="Bozze private della bacheca">
    <h3>Bozze della bacheca</h3>
    <p>Prepara una notizia o un corso per questa organizzazione. Le bozze non compaiono sul sito.</p>
    {notice&&<p role={notice.type}>{notice.value}</p>}
    {!opened?<button className="btn btn-light" type="button" onClick={()=>{setOpened(true);setNotice(null);}}>Nuova bozza</button>:<form onSubmit={submit} aria-busy={busy}>
      <fieldset disabled={busy||retry}>
        <label>Contenuto<select value={form.postType} onChange={event=>change('postType',event.target.value as BoardForm['postType'])}>
          <option value="news">Notizia</option><option value="course">Corso</option>
        </select></label>
        <label>Titolo<input value={form.title} maxLength={180} required onChange={event=>change('title',event.target.value)}/></label>
        <label>Testo della bozza<textarea value={form.body} maxLength={20000} required rows={5} onChange={event=>change('body',event.target.value)}/></label>
        {form.postType==='course'&&<>
          <label>Tipo di corso<select value={form.environment} required onChange={event=>change('environment',event.target.value)}>
            <option value="">Scegli il tipo</option><option value="indoor">Indoor</option><option value="ambiente">In ambiente</option>
          </select></label>
          <label>Modalità del luogo<select value={form.locationMode} onChange={event=>change('locationMode',event.target.value)}>
            <option value="">Non dichiarata</option><option value="on_site">Presso la sede</option><option value="outdoors">All’aperto</option>
          </select></label>
          <label>Nome del luogo<input value={form.place} maxLength={250} required onChange={event=>change('place',event.target.value)}/></label>
          <div className="cb-private-board__pair">
            <label>Codice paese (es. IT)<input value={form.country} maxLength={2} onChange={event=>change('country',event.target.value)}/></label>
            <label>Comune<input value={form.town} maxLength={150} onChange={event=>change('town',event.target.value)}/></label>
          </div>
          <label>Area amministrativa<input value={form.area} maxLength={100} onChange={event=>change('area',event.target.value)}/></label>
          <label>Indirizzo<input value={form.address} maxLength={300} onChange={event=>change('address',event.target.value)}/></label>
          <label>Punto di ritrovo<input value={form.meeting} maxLength={400} onChange={event=>change('meeting',event.target.value)}/></label>
          <p>Prezzo e posti si possono lasciare vuoti se non dichiarati. Il valore 0 è esplicito.</p>
          <div className="cb-private-board__pair">
            <label>Prezzo in EUR<input value={form.price} maxLength={10} inputMode="decimal" onChange={event=>change('price',event.target.value)}/></label>
            <label>Capienza<input value={form.capacity} maxLength={6} inputMode="numeric" onChange={event=>change('capacity',event.target.value)}/></label>
            <label>Posti disponibili<input value={form.places} maxLength={6} inputMode="numeric" onChange={event=>change('places',event.target.value)}/></label>
          </div>
          <p>Orari locali in Europe/Rome.</p>
          {form.sessions.map((session,index)=><fieldset key={index} className="cb-private-board__session">
            <legend>Sessione {index+1}</legend>
            <label>Inizio<input type="datetime-local" required value={session.start}
              onChange={event=>change('sessions',form.sessions.map((x,i)=>i===index?{...x,start:event.target.value}:x))}/></label>
            <label>Fine<input type="datetime-local" required value={session.end}
              onChange={event=>change('sessions',form.sessions.map((x,i)=>i===index?{...x,end:event.target.value}:x))}/></label>
            {form.sessions.length>1&&<button className="btn btn-light" type="button" onClick={()=>change('sessions',form.sessions.filter((_,i)=>i!==index))}>Rimuovi sessione {index+1}</button>}
          </fieldset>)}
          {form.sessions.length<6&&<button className="btn btn-light" type="button" onClick={()=>change('sessions',[...form.sessions,{start:'',end:''}])}>Aggiungi sessione</button>}
        </>}
      </fieldset>
      <button className="btn btn-accent" type="submit" disabled={busy}>{busy?'Salvataggio in corso…':retry?'Riprova il salvataggio':'Salva bozza privata'}</button>
    </form>}
  </section>;
}
