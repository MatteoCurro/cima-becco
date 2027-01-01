import {useEffect,useState,type ReactNode} from 'react';
import {useAuthUser} from '../lib/auth';
import {supabase} from '../lib/api';
import {COMMUNITY_ACCOUNTS_READY} from '../lib/communityAccess';
import {editorialDossierHref,readEditorialDestination} from '../lib/editorialNavigation';
import {verifiedSession,type ClaimScope} from '../lib/organizationClaimRequest';
import {PRIVATE_ORG_BOARD_READY} from '../lib/privateOrganizationBoard';
import {EditorialWorkspaceShell} from './EditorialWorkspaceShell';
import {EditorialWorkspacePanels} from './EditorialWorkspacePanels';
import {SiteHeader} from './SiteChrome';
import {OrganizationBoardWorkspaceSlot} from './OrganizationBoardWorkspaceSlot';
import {OrganizationDescriptionProposal} from './OrganizationDescriptionProposal';
import {OrganizationCanonicalDescription} from './OrganizationCanonicalDescription';
import {OrganizationGalleryPanel} from './OrganizationGalleryPanel';
import './organizationClaimRequest.css';
import {RefugeManagerServices} from './RefugeManagerServices';
import {RefugeManagerInformation} from './RefugeManagerInformation';

const BASE=import.meta.env.BASE_URL;
const accountLink={href:BASE+'#account',label:'Vai a Il mio Becco'};
type Context={href:string;name:string;role:'manager'|'editor'|null;managerAssignment?:string};

function DossierFrame({title='Gestisci scheda',description,href=accountLink.href,label=accountLink.label,children,embedded=false}:{
  title?:string;description?:string;href?:string;label?:string;children:ReactNode;embedded?:boolean;
}){
  if(embedded)return <section className="cb-org-inline"><a href="/#account/assegnazioni">← Le mie organizzazioni</a><h2>{title}</h2>{description&&<p>{description}</p>}{href!==accountLink.href&&<p><a href={href}>{label}</a></p>}{children}</section>;
  return <><SiteHeader center={null}/>
    <EditorialWorkspaceShell context="Gestisci scheda" title={title} description={description}
      returnLink={{href,label}} navigation={[]}>
      <div className="cb-editorial-workspace__panel">{children}</div>
    </EditorialWorkspaceShell>
  </>;
}

export function DossierManagementPage(){
  const user=useAuthUser();
  const destination=readEditorialDestination(window.location.search);
  if(!COMMUNITY_ACCOUNTS_READY||!user)return <DossierFrame>
    <p>Accedi con l’account a cui è stata affidata la scheda.</p>
  </DossierFrame>;
  if(destination.mode!=='target')return <DossierFrame><p role="status">Scheda non disponibile.</p></DossierFrame>;
  return <DossierForAccount key={user.id+':'+destination.scope.kind+':'+destination.scope.atlasId}
    accountId={user.id} {...destination.scope}/>;
}

export function DossierForAccount({kind,atlasId,accountId,embedded=false}:ClaimScope&{accountId:string;embedded?:boolean}){
  const [context,setContext]=useState<Context|null>();
  useEffect(()=>{
    const controller=new AbortController();
    async function read():Promise<Context|null>{
      const identity=await verifiedSession(accountId,controller.signal);
      if(!identity?.confirmed||controller.signal.aborted)return null;
      const {data,error}=await supabase.from('cima_org_targets').select('kind,atlas_id,slug,display_name,active')
        .eq('kind',kind).eq('atlas_id',atlasId).eq('active',true)
        .setHeader('Authorization','Bearer '+identity.token).abortSignal(controller.signal).maybeSingle();
      if(error||!data||data.kind!==kind||data.atlas_id!==atlasId||typeof data.display_name!=='string')return null;
      const href=editorialDossierHref(data);
      if(!href)return null;
      // The target is public. Read only roles owned by this verified user and scoped to this target.
      const now=new Date().toISOString();
      const roles=await supabase.from('cima_org_assignments').select('id,role')
        .eq('kind',kind).eq('atlas_id',atlasId).eq('user_id',accountId).in('role',['manager','editor'])
        .is('revoked_at',null).lte('valid_from',now).or('valid_until.is.null,valid_until.gt.'+now)
        .setHeader('Authorization','Bearer '+identity.token).abortSignal(controller.signal).limit(2);
      if(roles.error||!Array.isArray(roles.data))return null;
      const manager=roles.data.find(row=>row.role==='manager'&&typeof row.id==='string');
      return {href,name:data.display_name,
        role:manager?'manager':roles.data.some(row=>row.role==='editor'&&typeof row.id==='string')?'editor':null,
        managerAssignment:manager?.id};
    }
    void read().then(row=>{if(!controller.signal.aborted)setContext(row);})
      .catch(()=>{if(!controller.signal.aborted)setContext(null);});
    return()=>controller.abort();
  },[kind,atlasId,accountId]);

  if(!context)return <DossierFrame embedded={embedded}><p role="status">
    {context===null?'Scheda non disponibile.':'Verifica della scheda in corso…'}
  </p></DossierFrame>;
  if(!context.role)return <DossierFrame embedded={embedded} title={context.name} href={context.href} label="Visualizza scheda">
    <p role="status">Non risulta un incarico attivo per questa scheda.</p>
  </DossierFrame>;

  const panels=[
    ...(kind==='refuge'?[{id:'informazioni',label:'Informazioni',content:<RefugeManagerInformation atlasId={atlasId}/>}]:[]),
    ...(kind==='refuge'?[{id:'servizi',label:'Servizi',content:<RefugeManagerServices atlasId={atlasId}/>}]:[]),
    ...(PRIVATE_ORG_BOARD_READY&&kind!=='refuge'?[{
      id:'bacheca',label:'Notizie e corsi',content:<OrganizationBoardWorkspaceSlot kind={kind} atlasId={atlasId}
        managerAssignment={context.managerAssignment} venueName={context.name} publicHref={context.href}/>,
    }]:[]),
    ...(kind==='gym'&&context.role==='manager'?[{id:'foto',label:'Foto',content:<OrganizationGalleryPanel atlasId={atlasId}/>}]:[]),
    ...(context.role==='manager'?[{id:'descrizione',label:'Descrizione',content:<OrganizationCanonicalDescription kind={kind}
      atlasId={atlasId} accountId={accountId}/>}]:kind!=='refuge'?[{id:'descrizione',label:'Descrizione',content:<OrganizationDescriptionProposal kind={kind}
      atlasId={atlasId} accountId={accountId} view="workspace"/>}]:[]),
  ];
  return <DossierFrame embedded={embedded} title={context.name} href={context.href} label="Visualizza scheda"
    description="Gestisci i contenuti della tua scheda.">
    <EditorialWorkspacePanels label="Contenuti della scheda" panels={panels}
      initial={window.location.hash==='#descrizione'&&(context.role==='manager'||kind!=='refuge')?'descrizione':kind==='refuge'?'informazioni':'bacheca'}/>
  </DossierFrame>;
}
