import { lazy, Suspense, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useAuthUser } from '../lib/auth';
import { boardDraftAssignment, EMPTY_BOARD_FORM, prepareBoardDraft, PRIVATE_ORG_BOARD_READY,
  getBoardDraft, listBoardDrafts, saveBoardDraft, updateBoardDraft, canUseUnifiedBoardPublication, publishSavedBoard,
  DIRECT_COURSE_PUBLICATION_READY, DIRECT_RICH_NEWS_READY, publishNewBoardCourse, publishNewBoardNews,
  type BoardDraftDetail, type BoardDraftRow, type BoardForm, type BoardScope } from '../lib/privateOrganizationBoard';
import { readBoardPublication, type BoardPublicationState } from '../lib/privateBoardPublication';
import { OrganizationBoardPublicationControls } from './OrganizationBoardPublicationControls';
import './organizationClaimRequest.css';
import './organizationPrivateBoard.css';
import './organizationRichNews.css';
import {EditorContentView} from '../lib/editorContentRender';
import {emptyNewsBodyV1,fromNewsEditor} from '../lib/newsBodyV1';
const RichNewsEditor=import.meta.env.VITE_ORG_NEWS_RICH_EDITOR_ENABLED==='true'
  ? lazy(()=>import('./OrganizationNewsBodyEditor')):null;

export type OrganizationBoardWorkspaceProps=BoardScope&{
  enabled?:boolean;managerAssignment?:string;venueName?:string;publicHref?:string;
};
type WorkspaceContext=Omit<OrganizationBoardWorkspaceProps,'enabled'>;

export function OrganizationPrivateBoard({enabled=false,...scope}:OrganizationBoardWorkspaceProps) {
  if(!enabled||!PRIVATE_ORG_BOARD_READY)return null;
  return <ScopedAccount {...scope}/>;
}
function OptionalGroup({collapsed,label,children}:{collapsed:boolean;label:string;children:ReactNode}){
  return collapsed?<details><summary>{label}</summary>{children}</details>:<>{children}</>;
}

function ScopedAccount(scope:WorkspaceContext) {
  const account=useAuthUser();
  if(!account)return null;
  return <BoardEditor {...scope} key={`${account.id}:${scope.kind}:${scope.atlasId}`}/>;
}
function BoardEditor({kind,atlasId,managerAssignment,venueName,publicHref}:WorkspaceContext) {
  const [assignment,setAssignment]=useState<string|null>(null);
  const [unifiedPublication,setUnifiedPublication]=useState(false);
  const [rows,setRows]=useState<BoardDraftRow[]>([]);
  const [next,setNext]=useState<string|null>(null);
  const [page,setPage]=useState(0);
  const [opened,setOpened]=useState(false);
  const editorForm=useRef<HTMLFormElement>(null);
  useEffect(()=>{
    if(!opened||!editorForm.current)return;
    const form=editorForm.current;
    form.focus({preventScroll:true});
    form.scrollIntoView({block:'start',behavior:'instant'});
  },[opened]);
  const [editing,setEditing]=useState<BoardDraftDetail|null>(null);
  const [form,setForm]=useState(EMPTY_BOARD_FORM);
  const [editingRich,setEditingRich]=useState(false);
  const [richProblem,setRichProblem]=useState<string|null>(null);
  const readOnlyRich=Boolean(form.bodyV1&&!RichNewsEditor);
  const [busy,setBusy]=useState(false);
  const [publicationPending,setPublicationPending]=useState(false);
  const [retry,setRetry]=useState(false);
  const [stale,setStale]=useState(false);
  const [notice,setNotice]=useState<{type:'status'|'alert';value:string;published?:boolean}|null>(null);
  const controller=useRef<AbortController|null>(null);
  const inFlight=useRef(false);
  const attempt=useRef<{id:string;draft:ReturnType<typeof prepareBoardDraft>;forReview:boolean;publish:boolean;savedState?:BoardPublicationState}|null>(null);

  const manager=Boolean(assignment&&assignment===managerAssignment&&publicHref);
  const canPublish=manager||unifiedPublication;
  const coursePilot=DIRECT_COURSE_PUBLICATION_READY&&canPublish;
  const newsPilot=DIRECT_RICH_NEWS_READY&&canPublish;
  const directPilot=coursePilot||newsPilot;
  const directCourse=coursePilot&&!editing&&form.postType==='course';
  const directNews=newsPilot&&!editing&&form.postType==='news'&&!!form.bodyV1;
  const directSaved=Boolean(editing&&unifiedPublication);
  const direct=directCourse||directNews||directSaved;
  const simpleCourse=coursePilot&&form.postType==='course';
  const simpleNews=newsPilot&&form.postType==='news';

  function showRows(value:BoardDraftRow[],pageIndex:number) {
    setRows(value);
    setNext(value.length===10 ? value.at(-1)?.id??null : null);
    setPage(pageIndex);
  }
  useEffect(()=>{
    const nextController=new AbortController();
    controller.current=nextController;
    void (async()=>{
      const granted=await boardDraftAssignment({kind,atlasId},nextController.signal);
      if(!granted||nextController.signal.aborted)return;
      const first=await listBoardDrafts({kind,atlasId},granted,null,nextController.signal);
      if(nextController.signal.aborted||first.status!=='ok')return;
      showRows(first.value,0);setAssignment(granted);
      const allowed=await canUseUnifiedBoardPublication({kind,atlasId},granted,nextController.signal);
      if(!nextController.signal.aborted)setUnifiedPublication(allowed);
    })().catch(()=>{ /* Unknown or unavailable stays closed. */ });
    return ()=>{nextController.abort();controller.current=null;};
  },[kind,atlasId,managerAssignment]);

  function deny() {
    setAssignment(null);setUnifiedPublication(false);setForm(EMPTY_BOARD_FORM);setEditingRich(false);setRichProblem(null);setEditing(null);setRows([]);
    attempt.current=null;setRetry(false);setStale(false);
    setNotice({type:'alert',value:'L’incarico non è più confermato per questa scheda.'});
  }
  function change<K extends keyof BoardForm>(key:K,value:BoardForm[K]){
    setForm(prev=>({...prev,[key]:value}));
  }

  async function loadPage(cursor:string|null,targetPage:number,keepNotice=false) {
    const active=controller.current;
    if(!assignment||!active||inFlight.current)return;
    inFlight.current=true;setBusy(true);
    if(!keepNotice)setNotice(null);
    try{
      const answer=await listBoardDrafts({kind,atlasId},assignment,cursor,active.signal);
      if(active.signal.aborted)return;
      if(answer.status==='ok')showRows(answer.value,targetPage);
      else if(answer.status==='denied')deny();
      else setNotice({type:'alert',value:'Non è stato possibile ricaricare le bozze.'});
    }catch{if(!active.signal.aborted)setNotice({type:'alert',value:'Non è stato possibile ricaricare le bozze.'});}
    finally{inFlight.current=false;if(!active.signal.aborted)setBusy(false);}
  }
  async function openExisting(id:string) {
    const active=controller.current;
    if(!assignment||!active||inFlight.current)return;
    inFlight.current=true;setBusy(true);setNotice(null);
    try{
      const answer=await getBoardDraft({kind,atlasId},assignment,id,active.signal);
      if(active.signal.aborted)return;
      if(answer.status==='ok'){
        setEditing(answer.value);setForm(answer.value.form);setEditingRich(Boolean(newsPilot&&answer.value.form.bodyV1));setRichProblem(null);setOpened(true);setStale(false);setRetry(false);attempt.current=null;
      }else if(answer.status==='denied')deny();
      else setNotice({type:'alert',value:'Bozza non disponibile per questo incarico.'});
    }catch{if(!active.signal.aborted)setNotice({type:'alert',value:'Bozza non disponibile per questo incarico.'});}
    finally{inFlight.current=false;if(!active.signal.aborted)setBusy(false);}
  }
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const active=controller.current;
    if(!assignment||!active||inFlight.current||stale||publicationPending||richProblem||readOnlyRich)return;
    try{
      const button=(event.nativeEvent as SubmitEvent).submitter;
      const forReview=Boolean(editing&&canPublish);
      const publish=direct&&button instanceof HTMLButtonElement&&button.value==='publish';
      if(!attempt.current){
        const draft=prepareBoardDraft(form);
        if(publish&&draft.post.post_type==='course'&&!draft.sessions.some(session=>Date.parse(session.ends_at)>Date.now())){
          throw Error('Indica almeno una sessione non ancora conclusa.');
        }
        attempt.current={id:crypto.randomUUID(),draft,forReview,publish};
      }
    }catch(error){setNotice({type:'alert',value:error instanceof Error?error.message:'Controlla i dati.'});return;}
    const current=attempt.current;
    inFlight.current=true;setBusy(true);setNotice(null);
    let reload=false;
    try{
      if(current.publish&&editing&&!current.savedState){
        const checked=await readBoardPublication({kind,atlasId,assignment,id:editing.id},active.signal);
        if(active.signal.aborted)return;
        if(checked.status==='denied'){deny();return;}
        if(checked.status!=='ok')throw Error('Stato del contenuto non disponibile');
        if(!checked.state.enabled||checked.state.draftRevision!==editing.revision){
          setStale(true);setRetry(false);setNotice({type:'alert',value:'Il contenuto è cambiato. Riaprilo prima di pubblicare.'});return;
        }
        current.savedState=checked.state;
      }
      const answer=current.publish&&editing&&current.savedState
        ? await publishSavedBoard({kind,atlasId},assignment,editing,current.savedState,current.draft,current.id,active.signal)
        : current.publish
        ? await (current.draft.post.post_type==='news'?publishNewBoardNews:publishNewBoardCourse)({kind,atlasId},assignment,current.draft,current.id,active.signal)
        : editing ? await updateBoardDraft({kind,atlasId},assignment,editing,current.draft,current.id,current.forReview,active.signal)
        : await saveBoardDraft({kind,atlasId},assignment,current.draft,current.id,active.signal);
      if(active.signal.aborted)return;
      if(answer.status==='published'){
        attempt.current=null;setRetry(false);setForm(EMPTY_BOARD_FORM);setEditingRich(false);setRichProblem(null);setOpened(false);reload=true;
        setNotice({type:'status',value:current.draft.post.post_type==='news'?'Notizia pubblicata sulla scheda.':'Corso pubblicato sulla scheda.',published:true});
        window.dispatchEvent(new CustomEvent('cb-organization-board-public-changed',{detail:{kind,atlasId}}));
      }else if(answer.status==='saved') {
        setNotice({type:'status',value:current.forReview
          ? directPilot?'Modifiche salvate. La versione pubblica non è cambiata.':'Bozza salvata.'
          : 'Bozza privata salvata. Nulla è stato pubblicato.'});
        attempt.current=null;setRetry(false);
        if(editing&&'revision' in answer&&typeof answer.revision==='number') {
          let updated={...editing,form,revision:answer.revision,reviewReady:current.forReview};
          if(current.draft.post.body_v1){
            // Do not preview or publish potentially different optimistic content.
            const actual=await getBoardDraft({kind,atlasId},assignment,editing.id,active.signal)
              .catch(()=>({status:'unknown'} as const));
            if(active.signal.aborted)return;
            if(actual.status==='denied'){deny();return;}
            if(actual.status!=='ok'||actual.value.revision!==answer.revision||!actual.value.form.bodyV1){
              setStale(true);setNotice({type:'alert',value:'Salvataggio confermato. Ricarica la revisione per verificare il testo effettivo.'});return;
            }
            updated=actual.value;setForm(updated.form);setEditingRich(false);setRichProblem(null);
          }
          setEditing(updated);
          setRows(previous=>previous.map(row=>row.id===updated.id
            ? {...row,title:form.title.trim(),revision:updated.revision,reviewReady:updated.reviewReady}:row));
        }else{
          setForm(EMPTY_BOARD_FORM);setEditingRich(false);setRichProblem(null);setOpened(false);reload=true;
        }
      }else if(answer.status==='denied')deny();
      else if(answer.status==='stale'){
        setStale(true);setRetry(false);
        setNotice({type:'alert',value:editing
          ? 'La versione è cambiata. Il tuo testo resta nel modulo finché non scegli di caricare la versione corrente.'
          : 'L’incarico è cambiato. Riapri la bacheca per verificare l’accesso.'});
        if(!editing)setAssignment(null);
      }else if(answer.status==='invalid'){
        attempt.current=null;setRetry(false);
        setNotice({type:'alert',value:current.publish?'Impossibile pubblicare. Controlla il contenuto e, per i corsi, gli orari.':'Bozza rifiutata. Verifica i dati e le sessioni; il testo resta nel modulo.'});
      }else{
        setRetry(true);
        setNotice({type:'alert',value:current.publish?(current.draft.post.post_type==='news'?'Pubblicazione non confermata. Riprova senza duplicare la notizia.':'Pubblicazione non confermata. Riprova senza duplicare il corso.'):'Salvataggio non confermato. Riprova senza duplicare la bozza.'});
      }
    }catch{
      if(!active.signal.aborted){
        setRetry(true);setNotice({type:'alert',value:current.publish?(current.draft.post.post_type==='news'?'Pubblicazione non confermata. Riprova senza duplicare la notizia.':'Pubblicazione non confermata. Riprova senza duplicare il corso.'):'Salvataggio non confermato. Riprova senza duplicare la bozza.'});
      }
    }finally{
      inFlight.current=false;
      if(!active.signal.aborted)setBusy(false);
    }
    if(reload&&!active.signal.aborted)await loadPage(null,0,true);
  }

  if(!assignment)return notice?<p role={notice.type}>{notice.value}</p>:null;
  return <section className="cb-organization-claim cb-private-board" aria-label={directPilot?'Gestione di notizie e corsi':'Bozze private della bacheca'}>
    {!opened&&<><h3>{directPilot?'Notizie e corsi':'Bozze della bacheca'}</h3>
    <p>{(coursePilot&&newsPilot)?'Pubblica una notizia o un corso, oppure riprendi un contenuto salvato.':coursePilot?'Pubblica un nuovo corso o riprendi un contenuto salvato.':newsPilot?'Pubblica una nuova notizia o riprendi un contenuto salvato.':'Prepara una notizia o un corso per questa organizzazione. Le bozze non compaiono sul sito.'}</p></>}
    {notice&&<p role={notice.type}>{notice.value}{notice.published&&publicHref&&<> <a href={publicHref}>Visualizza scheda</a></>}</p>}
    {!opened?<div>
      <div className="cb-private-board__actions cb-private-board__actions--create">
        {coursePilot&&<button className="btn btn-accent" type="button" disabled={busy}
          onClick={()=>{setForm({...EMPTY_BOARD_FORM,postType:'course'});setEditingRich(false);setRichProblem(null);setEditing(null);setOpened(true);setNotice(null);}}>Nuovo corso</button>}
        <button className="btn btn-light" type="button" disabled={busy} onClick={()=>{const useRich=newsPilot;
          setForm(useRich?{...EMPTY_BOARD_FORM,bodyV1:emptyNewsBodyV1()}:EMPTY_BOARD_FORM);
          setEditingRich(useRich);setRichProblem(null);setEditing(null);setOpened(true);setNotice(null);}}>{directPilot?'Nuova notizia':'Nuova bozza'}</button>
      </div>
      <h4>{directPilot?'Contenuti salvati':'Le mie bozze'}</h4>
      {!rows.length&&<p>{directPilot?'Nessun contenuto da mostrare.':page?'Nessun’altra bozza.':'Non ci sono ancora bozze per questo incarico.'}</p>}
      {rows.length>0&&<ul className="cb-private-board__list">{rows.map(row=><li key={row.id}>
        <button className="btn btn-light" type="button" disabled={busy} onClick={()=>void openExisting(row.id)}>{directPilot?'Apri':'Continua'} {row.title}</button>
        <small>{row.postType==='course'?'Corso':'Notizia'}</small>
      </li>)}</ul>}
      {(page>0||next)&&<div className="cb-private-board__actions">
        {page>0&&<button className="btn btn-light" type="button" disabled={busy} onClick={()=>void loadPage(null,0)}>Torna alla prima pagina</button>}
        {next&&<button className="btn btn-light" type="button" disabled={busy} onClick={()=>void loadPage(next,page+1)}>Bozze successive</button>}
      </div>}
    </div>:<form ref={editorForm} tabIndex={-1} aria-label="Editor notizie e corsi" onSubmit={submit} aria-busy={busy}>
      {editing&&<h4>{form.postType==='course'?'Modifica corso':'Modifica notizia'}</h4>}
      {directCourse&&<h4>Nuovo corso</h4>}
      {directNews&&<h4>Nuova notizia</h4>}
      {editing&&!stale&&!retry&&<OrganizationBoardPublicationControls kind={kind} atlasId={atlasId}
        assignment={assignment} id={editing.id} revision={editing.revision} hidePublish={directSaved}
        disabled={busy||!!richProblem||JSON.stringify(form)!==JSON.stringify(editing.form)} onPending={setPublicationPending}/>}
      <div className="cb-private-board__actions cb-private-board__actions--editor">
        {!stale&&(!retry||!attempt.current?.publish)&&<button className={direct?'btn btn-light':'btn btn-accent'}
          type="submit" disabled={busy||publicationPending||readOnlyRich||!!richProblem}>{busy?'Salvataggio in corso…':retry?'Riprova il salvataggio':'Salva bozza'}</button>}
        {!stale&&direct&&(!retry||attempt.current?.publish)&&<button className="btn btn-accent" type="submit" value="publish"
          disabled={busy||publicationPending||readOnlyRich||!!richProblem}>{busy?'Pubblicazione in corso…':retry?'Riprova la pubblicazione':'Pubblica'}</button>}
        
        {editing&&stale&&<button className="btn btn-light" type="button" disabled={busy} onClick={()=>void openExisting(editing.id)}>Carica la versione corrente</button>}
        <button className="btn btn-light" type="button" disabled={busy||retry||publicationPending} onClick={()=>{
          setOpened(false);setEditing(null);setForm(EMPTY_BOARD_FORM);setEditingRich(false);setRichProblem(null);setNotice(null);setStale(false);setRetry(false);attempt.current=null;
        }}>{directPilot?'Annulla':'Torna alle bozze senza salvare'}</button>
      </div>
      <fieldset disabled={busy||retry||publicationPending}>
        {!direct&&!editing&&<label>Contenuto<select disabled={!!editing||!!form.bodyV1} value={form.postType} onChange={event=>change('postType',event.target.value as BoardForm['postType'])}>
          <option value="news">Notizia</option><option value="course">Corso</option>
        </select></label>}
        <label>Titolo<input value={form.title} maxLength={180} required onChange={event=>change('title',event.target.value)}/></label>
        {form.bodyV1
          ? <>
            {RichNewsEditor&&editingRich?<Suspense fallback={<p role="status">Apertura editor…</p>}>
              <RichNewsEditor body={form.bodyV1.body} disabled={busy||retry||publicationPending} onChange={body=>{
                try{change('bodyV1',fromNewsEditor(body));setRichProblem(null);}
                catch(error){setRichProblem(error instanceof Error?error.message:'Testo non valido.');}
              }}/>
            </Suspense>:RichNewsEditor
              ? <button className="btn btn-light" type="button" onClick={()=>setEditingRich(true)}>Modifica testo formattato</button>
              : <p>Questa notizia contiene formattazione. L’editor non è attivo: il testo resta in sola lettura.</p>}
            {richProblem?<p role="alert">{richProblem}</p>: editingRich
              ? <details className="cb-news-preview"><summary>Anteprima del testo</summary>
                <div className="cb-news-rich-body"><EditorContentView value={form.bodyV1}/></div>
              </details>
              : <section className="cb-news-rich-body" aria-label="Testo salvato">
                <EditorContentView value={form.bodyV1}/>
              </section>}
          </>
          : <>
            <label>{simpleCourse?'Descrizione del corso':simpleNews?'Testo della notizia':'Testo della bozza'}<textarea value={form.body} maxLength={20000} required rows={5} onChange={event=>change('body',event.target.value)}/></label>
            {RichNewsEditor&&form.postType==='news'&&!editing&&!form.body&&
              <button className="btn btn-light" type="button" onClick={()=>{change('bodyV1',emptyNewsBodyV1());setEditingRich(true);}}>
                Inizia con il testo formattato
              </button>}
          </>}
        {form.postType==='course'&&<>
          <label>Tipo di corso<select value={form.environment} required onChange={event=>{
            const environment=event.target.value;
            if(directCourse&&kind==='gym'&&venueName){
              setForm(previous=>({...previous,environment,
                place:environment==='indoor'&&!previous.place?venueName:
                  environment==='ambiente'&&previous.place===venueName?'':previous.place}));
            }else change('environment',environment);
          }}>
            <option value="">Scegli il tipo</option><option value="indoor">Indoor</option><option value="ambiente">In ambiente</option>
          </select></label>
          <label>{directCourse?'Dove si svolge':'Nome del luogo'}<input value={form.place} maxLength={250} required onChange={event=>change('place',event.target.value)}/></label>
          <OptionalGroup collapsed={simpleCourse} label="Dettagli del luogo (facoltativi)">
          <label>Modalità del luogo<select value={form.locationMode} onChange={event=>change('locationMode',event.target.value)}>
            <option value="">Non dichiarata</option><option value="on_site">Presso la sede</option><option value="outdoors">All’aperto</option>
          </select></label>
          <div className="cb-private-board__pair">
            <label>{directCourse?'Paese (sigla, es. IT)':'Codice paese (es. IT)'}<input value={form.country} maxLength={2} onChange={event=>change('country',event.target.value)}/></label>
            <label>Comune<input value={form.town} maxLength={150} onChange={event=>change('town',event.target.value)}/></label>
          </div>
          <label>{directCourse?'Provincia o regione':'Area amministrativa'}<input value={form.area} maxLength={100} onChange={event=>change('area',event.target.value)}/></label>
          <label>Indirizzo<input value={form.address} maxLength={300} onChange={event=>change('address',event.target.value)}/></label>
          <label>Punto di ritrovo<input value={form.meeting} maxLength={400} onChange={event=>change('meeting',event.target.value)}/></label>
          </OptionalGroup>
          {!directCourse&&<p>Prezzo e posti si possono lasciare vuoti se non dichiarati. Il valore 0 è esplicito.</p>}
          <OptionalGroup collapsed={simpleCourse} label="Costo e posti (facoltativi)">
          <div className="cb-private-board__pair">
            <label>{directCourse?'Prezzo (€)':'Prezzo in EUR'}<input value={form.price} maxLength={10} inputMode="decimal" onChange={event=>change('price',event.target.value)}/></label>
            <label>{directCourse?'Posti totali':'Capienza'}<input value={form.capacity} maxLength={6} inputMode="numeric" onChange={event=>change('capacity',event.target.value)}/></label>
            <label>Posti disponibili<input value={form.places} maxLength={6} inputMode="numeric" onChange={event=>change('places',event.target.value)}/></label>
          </div>
          </OptionalGroup>
          <p>{simpleCourse?'Indica date e orari locali del corso.':'Orari locali in Europe/Rome.'}</p>
          {form.sessions.map((session,index)=><fieldset key={index} className="cb-private-board__session">
            <legend>Sessione {index+1}</legend>
            <label>Inizio<input type="datetime-local" step={simpleCourse?60:1} required value={session.start}
              onChange={event=>change('sessions',form.sessions.map((x,i)=>i===index?{...x,start:event.target.value}:x))}/></label>
            <label>Fine<input type="datetime-local" step={simpleCourse?60:1} required value={session.end}
              onChange={event=>change('sessions',form.sessions.map((x,i)=>i===index?{...x,end:event.target.value}:x))}/></label>
            {form.sessions.length>1&&<button className="btn btn-light" type="button" onClick={()=>change('sessions',form.sessions.filter((_,i)=>i!==index))}>Rimuovi sessione {index+1}</button>}
          </fieldset>)}
          {form.sessions.length<6&&<button className="btn btn-light" type="button" onClick={()=>change('sessions',[...form.sessions,{start:'',end:''}])}>Aggiungi sessione</button>}
        </>}
      </fieldset>
    </form>}
  </section>;
}
