import {useRef,useState,type ReactNode} from 'react';
import {AtlasIcon} from './AtlasIcon';
import {MenuIcon} from './icons';
import {Wordmark} from './SiteChrome';
import type {EditorialWorkspaceNav} from './EditorialWorkspaceShell';
import {EDITORIAL_CATALOG_CATEGORIES,type EditorialCatalogCategory} from '../lib/editorialCatalogRegistry.mjs';

export type ConsoleLink=EditorialWorkspaceNav&{id:'overview'|'claims'|'assignments'|'content'|'media'|'moderation'|'users'|'itineraries'|'drafts'|EditorialCatalogCategory};
const icons={overview:'target',claims:'anchor',assignments:'quickdraw',content:'mountain',media:'camera',moderation:'anchor',users:'target',itineraries:'route',drafts:'target'} as const;
function isCategory(id:string):id is EditorialCatalogCategory {
  return Object.prototype.hasOwnProperty.call(EDITORIAL_CATALOG_CATEGORIES,id);
}

export function EditorialAdminConsole({title,sectionTitle,description,home,returnLink,navigation,children}:{
  title:string;sectionTitle?:string;description?:string;home:string;returnLink?:EditorialWorkspaceNav;
  navigation:readonly ConsoleLink[];children:ReactNode;
}){
  const menu=useRef<HTMLDetailsElement>(null),toggle=useRef<HTMLElement>(null);
  const [mobileOpen,setMobileOpen]=useState(false);
  const links=(items:readonly ConsoleLink[])=>items.map(({id,href,label,current})=>
    <a key={id} href={href} aria-current={current?'page':undefined}>
      <AtlasIcon name={isCategory(id)?EDITORIAL_CATALOG_CATEGORIES[id].icon:icons[id]} size={18}/><span>{label}</span>
    </a>);
  const nav=<>
    <div>{links(navigation.filter(item=>item.id==='overview'))}</div>
    <div><p>ATLANTE</p>{links(navigation.filter(item=>item.id==='content'||item.id==='itineraries'||item.id==='drafts'||isCategory(item.id)))}</div>
    <div><p>GESTIONE</p>{links(navigation.filter(item=>['claims','assignments','moderation','media','users'].includes(item.id)))}</div>
  </>;
  return <div className="cb-admin-console">
    <a className="cb-admin-console__skip" href="#cb-admin-main">Vai al contenuto</a>
    <header className="cb-admin-console__topbar">
      <div className="cb-admin-console__brand"><Wordmark size={26} href={home} negative/><span>Console</span></div>
      <a className="cb-admin-console__exit" href={home}>Vai al sito <AtlasIcon name="arrow-up-right" size={16}/></a>
      <details className="cb-admin-console__mobile" ref={menu} onToggle={event=>setMobileOpen(event.currentTarget.open)} onKeyDown={event=>{
        if(event.key==='Escape'&&menu.current?.open){menu.current.open=false;toggle.current?.focus();}
      }}>
        <summary ref={toggle}><MenuIcon size={20}/> <span>Menu</span></summary>
        {mobileOpen&&<nav className="cb-admin-console__nav" aria-label="Sezioni dell’area di gestione">
          {nav}
          <a className="cb-admin-console__menu-exit" href={home}><AtlasIcon name="arrow-up-right" size={18}/>Vai al sito</a>
        </nav>}
      </details>
    </header>
    <div className="cb-admin-console__layout">
      <aside className="cb-admin-console__rail">
        <nav className="cb-admin-console__nav" aria-label="Sezioni dell’area di gestione">{nav}</nav>
      </aside>
      <main id="cb-admin-main" className="cb-editorial-workspace cb-admin-console__stage" tabIndex={-1}>
        <header className="cb-admin-console__heading">
          {returnLink&&<a className="cb-admin-console__back" href={returnLink.href}><AtlasIcon name="arrow-left" size={16}/>{returnLink.label}</a>}
          <span className="cb-admin-console__context">Amministrazione{sectionTitle&&<> <b aria-hidden="true">/</b> {sectionTitle}</>}</span>
          <h1>{title}</h1>
          {description&&<p>{description}</p>}
        </header>
        <div className="cb-org-admin--workspace">{children}</div>
      </main>
    </div>
  </div>;
}
