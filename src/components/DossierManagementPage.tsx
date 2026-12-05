import { useEffect, useState } from 'react';
import { useAuthUser } from '../lib/auth';
import { supabase } from '../lib/api';
import { COMMUNITY_ACCOUNTS_READY } from '../lib/communityAccess';
import { editorialDossierHref, readEditorialDestination } from '../lib/editorialNavigation';
import { verifiedSession, type ClaimScope } from '../lib/organizationClaimRequest';
import { DIRECT_COURSE_PUBLICATION_READY, DIRECT_RICH_NEWS_READY } from '../lib/privateOrganizationBoard';
import { EditorialWorkspaceShell } from './EditorialWorkspaceShell';
import { SiteHeader } from './SiteChrome';
import { OrganizationBoardWorkspaceSlot } from './OrganizationBoardWorkspaceSlot';
import { OrganizationDescriptionProposal } from './OrganizationDescriptionProposal';
import './organizationClaimRequest.css';

const BASE=import.meta.env.BASE_URL;
type Context={href:string;name:string;managerAssignment?:string};

export function DossierManagementPage(){
  const user=useAuthUser();
  const destination=readEditorialDestination(window.location.search);
  if((DIRECT_COURSE_PUBLICATION_READY||DIRECT_RICH_NEWS_READY)&&COMMUNITY_ACCOUNTS_READY&&user&&destination.mode==='target') {
    return <DossierForAccount key={user.id+':'+destination.scope.kind+':'+destination.scope.atlasId}
      accountId={user.id} pilot {...destination.scope}/>;
  }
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

function DossierForAccount({kind,atlasId,accountId,pilot=false}:ClaimScope&{accountId:string;pilot?:boolean}){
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
      if(!href)return null;
      const result:Context={href,name:data.display_name};
      if(!pilot)return result;
      // Targets are public. Scope the separate capability check to the verified user and target.
      const now=new Date().toISOString();
      const manager=await supabase.from('cima_org_assignments').select('id')
        .eq('kind',kind).eq('atlas_id',atlasId).eq('user_id',accountId).eq('role','manager')
        .is('revoked_at',null).lte('valid_from',now).or('valid_until.is.null,valid_until.gt.'+now)
        .setHeader('Authorization','Bearer '+identity.token).abortSignal(controller.signal).maybeSingle();
      if(!manager.error&&typeof manager.data?.id==='string')result.managerAssignment=manager.data.id;
      return result;
    }
    void read().then(row=>{if(!controller.signal.aborted)setContext(row);})
      .catch(()=>{if(!controller.signal.aborted)setContext(null);});
    return()=>controller.abort();
  },[kind,atlasId,accountId,pilot]);
  if(!context){
    const status=<p role="status">{context===null?'Scheda non disponibile.':'Verifica della scheda in corso…'}</p>;
    return pilot?<main className="cb-dossier-workspace"><h1>Gestisci scheda</h1>{status}</main>:status;
  }
  if(pilot&&context.managerAssignment)return <><SiteHeader center={null}/><EditorialWorkspaceShell context="Gestisci scheda" title={context.name}
    returnLink={{href:context.href,label:'Visualizza scheda'}}
    navigation={[{href:'#descrizione',label:'Descrizione'},{href:'#bacheca',label:'Notizie e corsi'}]}>
    <div id="descrizione"><OrganizationDescriptionProposal kind={kind} atlasId={atlasId} accountId={accountId} view="workspace" /></div>
    <div id="bacheca"><OrganizationBoardWorkspaceSlot kind={kind} atlasId={atlasId}
      managerAssignment={context.managerAssignment} venueName={context.name} publicHref={context.href} /></div>
  </EditorialWorkspaceShell></>;
  const legacy=<><a href={context.href}>Visualizza scheda</a><h2>{context.name}</h2>
    <OrganizationDescriptionProposal kind={kind} atlasId={atlasId} accountId={accountId} view="workspace" />
    <OrganizationBoardWorkspaceSlot kind={kind} atlasId={atlasId} />
  </>;
  return pilot?<main className="cb-dossier-workspace"><h1>Gestisci scheda</h1>{legacy}</main>:legacy;
}
