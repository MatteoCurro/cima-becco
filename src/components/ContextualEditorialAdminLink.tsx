import { useEffect, useState } from 'react';
import { useAuthUser } from '../lib/auth';
import { COMMUNITY_ACCOUNTS_READY } from '../lib/communityAccess';
import { isEditorialAdmin } from '../lib/editorialCms';
import { editorialAdminHref } from '../lib/editorialNavigation';
import { canonicalClaimScope, type ClaimScope } from '../lib/organizationClaimRequest';

export function ContextualEditorialAdminLink(scope:ClaimScope) {
  const user=useAuthUser();
  if(import.meta.env.VITE_EDITORIAL_ADMIN_ENABLED!=='true'||!COMMUNITY_ACCOUNTS_READY||!user||
     !canonicalClaimScope(scope)) return null;
  return <VerifiedLink key={user.id} {...scope} />;
}

function VerifiedLink(scope:ClaimScope) {
  const [allowed,setAllowed]=useState(false);
  useEffect(()=>{
    let current=true;
    void isEditorialAdmin().then(result=>{if(current)setAllowed(result);}).catch(()=>{});
    return()=>{current=false;};
  },[]);
  return allowed ? <a href={editorialAdminHref(scope)}>Modifica in amministrazione</a> : null;
}
