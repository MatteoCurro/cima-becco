import { useEffect, useState, type FormEvent } from 'react';
import { useAuthUser } from '../lib/auth';
import { COMMUNITY_ACCOUNTS_READY } from '../lib/communityAccess';
import { adapters, fieldDefinitions, type EditorialContent, type FieldKey } from '../lib/editorialCms';
import { ownProposals,proposalCapability,proposalLabel,proposalPatch,submitProposal,type Proposal } from '../lib/editorialProposals';
import { activeTarget,type OrganizationKind } from '../lib/organizationClaims';
import { AuthModal } from './AuthModal';
import './organizationClaims.css';

export function OrganizationProposalPanel({kind,atlasId}:{kind:OrganizationKind;atlasId:string}) {
  const user=useAuthUser();
  if(!COMMUNITY_ACCOUNTS_READY)return null;
  return <ProposalForm key={kind+atlasId+(user?.id??'guest')} kind={kind} atlasId={atlasId} signedIn={Boolean(user)} />;
}
function ProposalForm({kind,atlasId,signedIn}:{kind:OrganizationKind;atlasId:string;signedIn:boolean}) {
  const [available,setAvailable]=useState(false);
  const [eligible,setEligible]=useState<boolean|null>(null);
  const [rows,setRows]=useState<Proposal[]>([]);
  const [opened,setOpened]=useState(false);
  const [login,setLogin]=useState(false);
  const [field,setField]=useState<FieldKey>('description');
  const [edit,setEdit]=useState<EditorialContent>({});
  const [note,setNote]=useState('');
  const [pending,setPending]=useState(false);
  const [message,setMessage]=useState('');
  useEffect(()=>{
    let current=true;
    activeTarget(kind,atlasId).then(t=>{if(current&&t)setAvailable(true);}).catch(()=>{});
    return()=>{current=false;};
  },[kind,atlasId]);
  useEffect(()=>{
    if(!opened||!signedIn||!available)return;
    let current=true;
    proposalCapability().then(async allowed=>{
      if(!current)return;
      setEligible(allowed);
      if(allowed){ const data=await ownProposals(kind,atlasId);if(current)setRows(data); }
    }).catch(()=>{ if(current){setEligible(null);setMessage('Verifica non disponibile in questo momento.');} });
    return()=>{current=false;};
  },[opened,signedIn,available,atlasId,kind]);
  async function send(e:FormEvent) {
    e.preventDefault();
    if(eligible!==true||pending||note.trim().length<10)return;
    setPending(true);setMessage('');
    try {
      const row=await submitProposal(kind,atlasId,proposalPatch(kind,[field],edit),note.trim());
      setRows(prev=>[row,...prev]);setEdit({});setNote('');setOpened(false);setMessage('Proposta ricevuta. Non modifica subito la scheda pubblica.');
    } catch (error) {setMessage(error instanceof Error ? error.message : 'Invio non riuscito.');}
    finally {setPending(false);}
  }
  if(!available)return null;
  const definition=fieldDefinitions[field];
  const editProps={value:edit[field]??'',maxLength:definition.max,disabled:pending,onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLTextAreaElement>)=>setEdit(old=>({...old,[field]:e.target.value}))};
  function choose(key:FieldKey){setField(key);}
  return <section className="cb-org-claims" aria-label="Proposta di correzione">
    <h3>Proponi una correzione</h3>
    {!signedIn ? <><p>Per contribuire serve un account con email verificata.</p>
      <button onClick={()=>setLogin(true)}>Accedi per contribuire</button>{login&&<AuthModal onClose={()=>setLogin(false)} />}</>
    : <><button type="button" onClick={()=>{setOpened(o=>!o);}} aria-expanded={opened}>{opened?'Chiudi proposta':'Apri proposta e stato'}</button>
      {opened&&eligible===null&&!message&&<p role="status">Verifica dei permessi…</p>}
      {opened&&eligible===false&&<p>Verifica la tua email prima di inviare proposte.</p>}
      {opened&&eligible===true&&<form onSubmit={send}>
        <label>Campo da correggere<select value={field} onChange={e=>choose(e.target.value as FieldKey)}>
          {adapters[kind].fields.map(k=><option key={k} value={k}>{fieldDefinitions[k].label}</option>)}
        </select></label>
        <label>{definition.label}{definition.control==='textarea'?<textarea {...editProps} rows={4} required />:<input type={definition.control} {...editProps} required />}</label>
        <label>Motivo o fonte pubblica della correzione<textarea value={note} onChange={e=>setNote(e.target.value)} minLength={10} maxLength={1000} rows={2} required disabled={pending} /></label>
        <p>Indica solo informazioni pubbliche della struttura, senza recapiti personali o documenti.</p>
        <button disabled={pending||!(edit[field]??'').trim()||note.trim().length<10}>Invia proposta</button>
      </form>}
      {rows.length>0&&<ul>{rows.map(row=><li key={row.id}>{new Date(row.created_at).toLocaleDateString('it-IT')} · {proposalLabel[row.status]??'Registrata'}</li>)}</ul>}
      {message&&<p role="status">{message}</p>}
    </>}
  </section>;
}
