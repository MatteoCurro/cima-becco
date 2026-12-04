import { useEffect, useState } from 'react';
import { useAuthUser } from '../lib/auth';
import { supabase } from '../lib/api';
import { COMMUNITY_ACCOUNTS_READY } from '../lib/communityAccess';
import { editorialDossierHref, readEditorialDestination } from '../lib/editorialNavigation';
import { verifiedSession, type ClaimScope } from '../lib/organizationClaimRequest';
import { OrganizationBoardWorkspaceSlot } from './OrganizationBoardWorkspaceSlot';
import { OrganizationDescriptionProposal } from './OrganizationDescriptionProposal';
import './organizationClaimRequest.css';

const BASE=import.meta.env.BASE_URL;
type Context={href:string;name:string};

export function DossierManagementPage(){
  const user=useAuthUser();
  const destination=readEditorialDestination(window.location.search);
  return <main className="cb-dossier-workspace">
    <h1>Gestisci scheda</h1>
    {!COMMUNITY_ACCOUNTS_READY||!user
      ? <><p>Accedi con l’account a cui è stata affidata la scheda.</p><a href={BASE+'#account'}>Vai a Il mio Becco</a></>
      : destination.mode!=='target'
        ? <p role="status">Scheda non disponibile.</p>
        : <DossierForAccount key={user.id+':'+destination.scope.kind+':'+destination.scope.atlasId}
            accountId={user.id} {...destination.scope}/>}
  </main>;
}

function DossierForAccount({kind,atlasId,accountId}:ClaimScope&{accountId:string}){
  const [context,setContext]=useState<Context|null>();
  useEffect(()=>{
    const controller=new AbortController();
    async function read(){
      const identity=await verifiedSession(accountId,controller.signal);
      if(!identity?.confirmed||controller.signal.aborted)return null;
      const {data,error}=await supabase.from('cima_org_targets').select('kind,atlas_id,slug,display_name,active')
        .eq('kind',kind).eq('atlas_id',atlasId).eq('active',true)
        .setHeader('Authorization','Bearer '+identity.token).abortSignal(controller.signal).maybeSingle();
      if(error||!data||data.kind!==kind||data.atlas_id!==atlasId||typeof data.display_name!=='string')return null;
      const href=editorialDossierHref(data);
      return href?{href,name:data.display_name}:null;
    }
    void read().then(row=>{if(!controller.signal.aborted)setContext(row);})
      .catch(()=>{if(!controller.signal.aborted)setContext(null);});
    return()=>controller.abort();
  },[kind,atlasId,accountId]);
  if(!context)return <p role="status">{context===null?'Scheda non disponibile.':'Verifica della scheda in corso…'}</p>;
  return <><a href={context.href}>Visualizza scheda</a><h2>{context.name}</h2>
    <OrganizationDescriptionProposal kind={kind} atlasId={atlasId} accountId={accountId} view="workspace" />
    <OrganizationBoardWorkspaceSlot kind={kind} atlasId={atlasId} />
  </>;
}
