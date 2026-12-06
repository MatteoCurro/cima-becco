import type {ReactNode} from 'react';
import { accountHref, type AccountView } from '../lib/accountRoute';
import type { AuthUser } from '../lib/auth';
import { Avatar } from './Avatar';
import { ChartIcon, GearIcon, HeartIcon, RouteLineIcon } from './icons';

export function AccountIdentity({ user, view }: { user: AuthUser; view: AccountView }) {
  const links = [
    { id: 'routes', label: 'Diario', href: accountHref.routes, icon: <RouteLineIcon size={18} /> },
    { id: 'stats', label: 'Statistiche', href: accountHref.stats(), icon: <ChartIcon size={18} /> },
    { id: 'saved', label: 'Salvati', href: accountHref.saved(), icon: <HeartIcon size={18} /> },
  ] as const;
  return <>
    <PrivateAccountHeading user={user} action={<a className="ac-btn soft" href={accountHref.settings('profile')}>
      <GearIcon size={18} /> Impostazioni del profilo
    </a>} />
    <nav className="cb-personal-tabs" aria-label="Il mio Becco">
      {links.map(({id, icon, href, label}) => <a key={id} href={href}
        aria-current={id === view ? 'page' : undefined}>{icon}{label}</a>)}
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
