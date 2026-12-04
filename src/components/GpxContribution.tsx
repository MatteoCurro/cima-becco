import { useCallback, useEffect, useState } from 'react';
import { useAuthUser } from '../lib/auth';
import { AuthModal } from './AuthModal';
import { Modal } from './Modal';
import { GpxContributionForm, type GpxFormDraft } from './GpxContributionForm';
import { GPX_CONTRIBUTION_ENABLED, getGpxCapability, submitGpxProposal, withdrawPrivateGpxProposal, type GpxCapability, type GpxReceipt } from './gpxContributionApi';
import type { LoadedGpx } from './GpxDropzone';

type Stage = {mode:'closed'|'loading'|'sign-in'} |
  {mode:'error';message:string} | {mode:'ready';capability:GpxCapability};

export function GpxContribution({loaded,keep}:{loaded:LoadedGpx;keep:[number,number]|null}) {
  const account=useAuthUser();
  const [draft,setDraft]=useState<GpxFormDraft>({title:loaded.name.slice(0,120),kind:loaded.activity==='trail'||loaded.activity==='ferrata'?loaded.activity:'hike',
    description:'',license:false,sharePublicly:false});
  const [owned,setOwned]=useState<{accountId:string;file:LoadedGpx;receipt:GpxReceipt;isPrivate:boolean}|null>(null);
  const [correcting,setCorrecting]=useState(false);
  const receipt=owned&&account?.id===owned.accountId&&loaded===owned.file?owned.receipt:null;
  const [stage,setStage]=useState<Stage>({mode:'closed'});
  const close=useCallback(()=>setStage({mode:'closed'}),[]);
  useEffect(()=>{
    if (account && stage.mode==='sign-in') setStage({mode:'loading'});
    if (!account && stage.mode==='ready') setStage({mode:'sign-in'});
  },[account,stage.mode]);
  useEffect(()=>{
    if(stage.mode!=='loading')return;
    if(!account){setStage({mode:'sign-in'});return;}
    let active=true;
    void getGpxCapability().then(cap=>{
      if(!active)return;
      setStage(cap.eligible ? {mode:'ready',capability:cap} :
        {mode:'error',message:cap.reason==='email_not_confirmed'
          ? 'Conferma la tua email e accedi di nuovo per inviare una proposta.'
          : 'Questo account non è ancora abilitato all’invio. Puoi continuare ad analizzare e scaricare il file.'});
    }).catch(error=>{if(active)setStage({mode:'error',message:error instanceof Error?error.message:'Servizio non disponibile.'});});
    return()=>{active=false;};
  },[account,stage.mode]);
  function begin(){
    setStage(!GPX_CONTRIBUTION_ENABLED ? {mode:'error',message:'L’invio alla redazione non è attivo in questo ambiente. Puoi continuare ad analizzare e scaricare il file.'} :
      {mode:account?'loading':'sign-in'});
  }
  return <div className="gpx-published cb-gpx-contribute-entry">
    <strong>Analisi GPX locale</strong>
    <p>La traccia è analizzata nel browser. Puoi ritagliarla e scaricarla senza account. Nessun dato viene pubblicato automaticamente.</p>
    {correcting&&<p role="status">Proposta ritirata. Correggi il ritaglio e riapri il modulo per inviarla di nuovo in privato.</p>}
    <button className="btn btn-accent" type="button" onClick={begin}>Proponi alla redazione</button>
    {stage.mode==='sign-in' && <AuthModal onClose={close}/>}
    {stage.mode!=='closed'&&stage.mode!=='sign-in'&&<Modal title="Proponi un percorso" onClose={close}>
      {stage.mode==='loading'&&<p role="status">Controllo dell’account…</p>}
      {stage.mode==='error'&&<p role="alert">{stage.message}</p>}
      {stage.mode==='ready'&&account&&<GpxContributionForm key={account.id} loaded={loaded} keep={keep} draft={draft} onDraftChange={setDraft}
        receipt={receipt} onReceipt={(value,isPrivate)=>{setCorrecting(false);setOwned({accountId:account.id,file:loaded,receipt:value,isPrivate});}}
        onSubmit={proposal=>submitGpxProposal(proposal,stage.capability)}
        onWithdraw={owned?.isPrivate ? async value=>{
          if(value!==receipt||value.status!=='pending'||value.publicId)throw Error('Puoi ritirare solo una tua proposta privata in revisione.');
          await withdrawPrivateGpxProposal(value.id);
          setOwned(current=>current?.receipt===value?null:current);
          setCorrecting(true);
          close();
        } : undefined}/>}
    </Modal>}
  </div>;
}
