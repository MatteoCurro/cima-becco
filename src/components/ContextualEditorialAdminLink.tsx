import { useEffect, useState } from 'react';
import { useAuthUser } from '../lib/auth';
import { COMMUNITY_ACCOUNTS_READY } from '../lib/communityAccess';
import { isEditorialAdmin } from '../lib/editorialCms';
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
    void isEditorialAdmin().then(result=>{if(current)setAllowed(result);}).catch(()=>{});
    return()=>{current=false;};
  },[]);
  return allowed ? <a href={editorialAdminHref(scope)}>Modifica in amministrazione</a> : null;
}
