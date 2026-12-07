import type {ReactNode} from 'react';
import { accountHref, useHash, type AccountView } from '../lib/accountRoute';
import { personalProfileNavigation, publicProfileHref } from '../lib/accountNavigation';
import type { AuthUser } from '../lib/auth';
import { Avatar } from './Avatar';
import { GearIcon } from './icons';

export function AccountIdentity({ user, view, showNavigation = true }: { user: AuthUser; view: AccountView; contentEnabled?: boolean; showNavigation?:boolean }) {
  const publicHref = publicProfileHref(user.username);
  return <>
    <PrivateAccountHeading user={user} action={<div className="cb-personal-identity__actions">
      {publicHref && <a className="ac-btn soft" href={publicHref}>Anteprima profilo pubblico</a>}
      <a className="ac-btn soft" href={accountHref.settings('profile')} aria-label="Impostazioni del profilo">
        <GearIcon size={18} /> Impostazioni
      </a>
    </div>} />
    {showNavigation&&<AccountProfileTabs view={view}/>}
  </>;
}
export function AccountProfileTabs({view,action}:{view:AccountView;action?:ReactNode}){
  const hash=useHash();
  return <div className="cb-personal-navigation">
    <nav className="cb-personal-tabs" aria-label="Il mio Becco">
      {personalProfileNavigation(hash).map(({id,href,label,current})=>
        <a key={id} href={href} aria-current={current||(!hash&&id===view)?'page':undefined}>{label}</a>)}
    </nav>
    {action}
  </div>;
}

export function PrivateAccountHeading({user,action}:{user:AuthUser;action:ReactNode}){
  return <header className="cb-personal-identity">
      <Avatar url={user.avatarUrl} username={user.username} size={64} />
      <div>
        <span className="cb-personal-kicker">Il mio Becco</span>
        <h1>@{user.username}</h1>
      </div>
      {action}
    </header>;
}
