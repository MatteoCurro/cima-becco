import type {ReactNode} from 'react';
import {SiteFooter, SiteHeader} from './SiteChrome';
import './accountDiary.css';

export function PrivateAccountFrame({children,overlays}:{children:ReactNode;overlays?:ReactNode}){
  return <div className="cbv1-account-page">
    <SiteHeader center={null} />
    <main className="ac cb-personal-shell">{children}</main>
    <SiteFooter />
    {overlays}
  </div>;
}
