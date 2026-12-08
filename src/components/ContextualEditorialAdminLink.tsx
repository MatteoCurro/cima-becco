import { useEffect, useState } from 'react';
import { useAuthUser } from '../lib/auth';
import { COMMUNITY_ACCOUNTS_READY } from '../lib/communityAccess';
import { isEditorialAdmin } from '../lib/editorialCms';
import {isShelterEditorialKind,listShelterEditorialTargets,SHELTER_CATALOG_ENABLED} from '../lib/shelterEditorial';
import {canonicalEditorialScope,editorialAdminHref,type EditorialScope} from '../lib/editorialNavigation';

export function ContextualEditorialAdminLink(scope:EditorialScope) {
  const user=useAuthUser();
  if(import.meta.env.VITE_EDITORIAL_ADMIN_ENABLED!=='true'||!COMMUNITY_ACCOUNTS_READY||!user||
     !canonicalEditorialScope(scope)) return null;
  return <VerifiedLink key={user.id} {...scope} />;
}

function VerifiedLink(scope:EditorialScope) {
  const [allowed,setAllowed]=useState(false);
  useEffect(()=>{
    let current=true;
    setAllowed(false);
    void isEditorialAdmin().then(async result=>{
      if(!result||!current)return;
      if(SHELTER_CATALOG_ENABLED&&isShelterEditorialKind(scope.kind)){
        const rows=await listShelterEditorialTargets(scope.kind,[scope.atlasId]);
        if(current)setAllowed(rows.some(row=>row.atlas_id===scope.atlasId));
      }else if(current)setAllowed(true);
    }).catch(()=>{});
    return()=>{current=false;};
  },[scope.kind,scope.atlasId]);
  return allowed ? <a href={editorialAdminHref(scope)}>Modifica in amministrazione</a> : null;
}
