import type {ReactNode} from 'react';
import { accountHref, useHash, type AccountView } from '../lib/accountRoute';
import { personalProfileNavigation, publicProfileHref } from '../lib/accountNavigation';
import type { AuthUser } from '../lib/auth';
import { Avatar } from './Avatar';
import { GearIcon, HeartIcon, RouteLineIcon } from './icons';
import { AtlasIcon } from './AtlasIcon';

export function AccountIdentity({ user, view }: { user: AuthUser; view: AccountView; contentEnabled?: boolean }) {
  const hash = useHash();
  const links = personalProfileNavigation(hash);
  const icons: Record<string, ReactNode> = {
    routes: <RouteLineIcon size={18} />, saved: <HeartIcon size={18} />,
    contributions: <AtlasIcon name="camera" size={18} />,
  };
  const publicHref = publicProfileHref(user.username);
  return <>
    <PrivateAccountHeading user={user} action={<div className="cb-personal-identity__actions">
      {publicHref && <a className="ac-btn soft" href={publicHref}>Anteprima profilo pubblico</a>}
      <a className="ac-btn soft" href={accountHref.settings('profile')} aria-label="Impostazioni del profilo">
        <GearIcon size={18} /> <span>Impostazioni</span>
      </a>
    </div>} />
    <nav className="cb-personal-tabs" aria-label="Il mio Becco">
      {links.map(({id, href, label, current}) => <a key={id} href={href}
        aria-current={current || (!hash && id === view) ? 'page' : undefined}>{icons[id]}{label}</a>)}
    </nav>
  </>;
}

export function PrivateAccountHeading({user,action}:{user:AuthUser;action:ReactNode}){
  return <header className="cb-personal-identity">
      <Avatar url={user.avatarUrl} username={user.username} size={64} />
      <div>
        <span className="cb-personal-kicker">Il mio Becco · Area privata</span>
        <h1>@{user.username}</h1>
      </div>
      {action}
    </header>;
}
