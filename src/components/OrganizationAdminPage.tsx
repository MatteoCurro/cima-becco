import { useEffect, useState, type FormEvent } from 'react';
import { useAuthUser } from '../lib/auth';
import { COMMUNITY_ACCOUNTS_READY } from '../lib/communityAccess';
import { homeHref } from '../lib/navigation';
import { adminQueues, assign, isOrganizationAdmin, lookupAccount, reviewClaim, revoke, roleLabel, targetKey, type AssignmentRole, type ExactAccount } from '../lib/organizationClaims';
import { AuthModal } from './AuthModal';
import { OrganizationProposalQueue } from './OrganizationProposalQueue';
import { OrganizationEditorialCms } from './OrganizationEditorialCms';
import './organizationClaims.css';

type Queues = Awaited<ReturnType<typeof adminQueues>>;
export function OrganizationAdminPage() {
  const user = useAuthUser();
  const [login,setLogin] = useState(false);
  return <main className="cb-org-admin cb-org-claims">
    <a href={homeHref()}>Cima Becco</a>
    <h1>Amministrazione</h1>
    {!COMMUNITY_ACCOUNTS_READY ? <p>Accesso amministrativo non disponibile.</p>
    : !user ? <><p>Accedi con il tuo account per verificare i permessi.</p><button onClick={()=>setLogin(true)}>Accedi</button>
      {login && <AuthModal onClose={()=>setLogin(false)} />}</>
    : <AdminSession key={user.id} />}
  </main>;
}

function AdminSession() {
  const [view,setView] = useState<'loading'|'denied'|'ready'|'error'>('loading');
  useEffect(()=>{
    let current=true;
    isOrganizationAdmin().then(ok=>{if(current)setView(ok?'ready':'denied');})
      .catch(()=>{if(current)setView('error');});
    return ()=>{current=false;};
  },[]);
  if(view==='ready')return <AdminWorkspace />;
  return <p role="status">{view==='loading'?'Verifica dei permessi…':view==='denied'?'Accesso riservato agli amministratori.':'Impossibile verificare i permessi. Nessun dato amministrativo è stato caricato.'}</p>;
}

function AdminWorkspace() {
  const [section,setSection]=useState<'claims'|'editorial'|'proposals'>('claims');
  return <><nav aria-label="Aree amministrative"><button type="button" aria-pressed={section==='claims'} onClick={()=>setSection('claims')}>Richieste di gestione</button> <button type="button" aria-pressed={section==='editorial'} onClick={()=>setSection('editorial')}>Editor dei contenuti</button> <button type="button" aria-pressed={section==='proposals'} onClick={()=>setSection('proposals')}>Correzioni proposte</button></nav>
    {section==='claims'?<AdminQueues />:section==='editorial'?<OrganizationEditorialCms />:<OrganizationProposalQueue />}</>;
}

function AdminQueues() {
  const [rows,setRows] = useState<Queues>();
  const [error,setError] = useState(false);
  const [message,setMessage] = useState('');
  const [pending,setPending] = useState(false);
  const [epoch,setEpoch] = useState(0);
  const [email,setEmail] = useState('');
  const [account,setAccount] = useState<ExactAccount|null>(null);
  const [target,setTarget] = useState('');
  const [role,setRole] = useState<AssignmentRole>('manager');
  const [reason,setReason] = useState('');
  const [confirmed,setConfirmed] = useState(false);
  useEffect(()=>{
    let current=true;
    adminQueues().then(r=>{if(current)setRows(r);}).catch(()=>{if(current)setError(true);});
    return ()=>{current=false;};
  },[epoch]);

  async function act(work: ()=>Promise<unknown>, success: string) {
    if(pending)return;
    setPending(true);setMessage('');
    try {
      await work();
      setRows(undefined);setError(false);setEpoch(n=>n+1);setMessage(success);
    } catch {setMessage('Operazione non riuscita. Controlla i permessi, lo stato della richiesta ed eventuali assegnazioni esistenti.');}
    finally {setPending(false);}
  }
  async function search(e: FormEvent) {
    e.preventDefault();
    if(pending)return;
    setPending(true);setAccount(null);setConfirmed(false);setMessage('');
    try {
      const match = await lookupAccount(email.trim());
      setAccount(match);
      if(!match)setMessage('Nessun account abilitato corrisponde esattamente all’indirizzo.');
    } catch {setMessage('Ricerca non disponibile.');}
    finally {setPending(false);}
  }
  const labels = new Map((rows?.targets??[]).map(t=>[targetKey(t.kind,t.atlas_id),t] as const));
  return <>
    <p>Richieste per palestre e sezioni CAI. Note di verifica e indirizzi account non sono pubblici.</p>
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">Non è stato possibile caricare la coda.</p>}
    {!rows && !error && <p role="status">Caricamento…</p>}
    {rows && <div className="cb-org-admin__cols">
      <section><h2>Richieste in verifica</h2>
      {!rows.claims.length && <p>Nessuna richiesta da esaminare.</p>}
      <div className="cb-org-admin__cards">{rows.claims.map(c=><article key={c.id}>
        <h3>{labels.get(targetKey(c.kind,c.atlas_id))?.display_name || c.atlas_id}</h3>
        <p>Ricevuta il {new Date(c.created_at).toLocaleDateString('it-IT')}</p>
        <h4>Nota privata del richiedente</h4><pre>{c.evidence_note}</pre>
        <form onSubmit={e=>{
          e.preventDefault();
          const f=new FormData(e.currentTarget);
          const action=(e.nativeEvent as SubmitEvent).submitter?.getAttribute('value');
          if(action!=='approved' && action!=='rejected')return;
          void act(()=>reviewClaim(c.id,action,String(f.get('note')).trim(),f.get('role')==='editor'?'editor':'manager'),
            action==='approved'?'Richiesta approvata.':'Richiesta respinta.');
        }}>
          <label>Nota di revisione<textarea name="note" maxLength={1000} required rows={2} /></label>
          <label>Ruolo se approvata<select name="role"><option value="manager">Responsabile</option><option value="editor">Redattore</option></select></label>
          <button value="approved" disabled={pending}>Approva</button>
          <button value="rejected" disabled={pending}>Respingi</button>
        </form></article>)}</div>
      </section>
      <section><h2>Assegnazione diretta o cambio responsabile</h2>
        <form onSubmit={search}>
          <label>Email esatta di un account esistente<input type="email" required disabled={pending} autoComplete="off" value={email} onChange={e=>{setEmail(e.target.value);setAccount(null);setConfirmed(false);}} /></label>
          <button disabled={pending}>Verifica account</button>
        </form>
        {account && <form onSubmit={e=>{
          e.preventDefault();
          const row=labels.get(target);
          if(!row||!confirmed||!reason.trim())return;
          void act(async()=>{ await assign(row,account.user_id,role,reason.trim());setAccount(null);setEmail('');setReason('');setConfirmed(false);},'Assegnazione registrata.');
        }}>
          <p>Account verificato: <strong>{account.email}</strong></p>
          <label>Scheda<select required value={target} onChange={e=>{setTarget(e.target.value);setConfirmed(false);}}><option value="">Seleziona</option>
            {rows.targets.map(t=><option key={targetKey(t.kind,t.atlas_id)} value={targetKey(t.kind,t.atlas_id)}>{t.kind==='gym'?'Palestra':'CAI'}: {t.display_name}</option>)}</select></label>
          <label>Ruolo<select value={role} onChange={e=>{setRole(e.target.value==='editor'?'editor':'manager');setConfirmed(false);}}>
            <option value="manager">Responsabile</option><option value="editor">Redattore</option></select></label>
          {role==='manager' && <p>Se esiste già un responsabile, l’assegnazione lo sostituisce e revoca il suo vecchio ruolo di responsabile.</p>}
          <label>Motivo<textarea required maxLength={1000} rows={2} value={reason} onChange={e=>setReason(e.target.value)} /></label>
          <label><span><input type="checkbox" required checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} /> Confermo scheda, account e ruolo.</span></label>
          <button disabled={pending || !confirmed}>Assegna</button>
        </form>}
        <h2>Assegnazioni attive</h2>
        {!rows.assignments.length && <p>Nessuna assegnazione attiva.</p>}
        <div className="cb-org-admin__cards">{rows.assignments.map(a=><article key={a.id}>
          <h3>{labels.get(targetKey(a.kind,a.atlas_id))?.display_name || a.atlas_id}</h3>
          <p>{roleLabel[a.role]} · Account {a.user_id}</p>
          <form onSubmit={e=>{e.preventDefault();
            const why=String(new FormData(e.currentTarget).get('reason')).trim();
            if(why)void act(()=>revoke(a.id,why),'Assegnazione revocata.');
          }}>
            <label>Motivo della revoca<textarea name="reason" maxLength={1000} required rows={2} /></label>
            <label><span><input type="checkbox" required /> Confermo la revoca.</span></label>
            <button disabled={pending}>Revoca</button>
          </form>
        </article>)}</div>
      </section>
    </div>}
  </>;
}
