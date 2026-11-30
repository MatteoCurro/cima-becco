import type {ReactNode,MouseEvent} from 'react';
import {homeHref} from '../lib/navigation';
import {EXPLORE_CATEGORIES,type ExploreKind} from '../lib/exploreNavigation';

/**
 * Una sola navigazione contestuale per TUTTI gli indici.
 * I sei riferimenti più utili sono sempre visibili nella colonna, non chiusi
 * nel menu globale. La directory completa resta accessibile via <details>
 * e dal menu Esplora fullscreen dell'header.
 */
export const CONTEXTUAL_INDICES:Readonly<Record<ExploreKind,readonly ExploreKind[]>>={
  routes:['routes','trekking','ferrate','rifugi','peaks','paesi'],
  ferrate:['ferrate','routes','falesie','peaks','rifugi','trekking'],
  trekking:['trekking','routes','rifugi','bivacchi','paesi','peaks'],
  peaks:['peaks','passi','routes','ferrate','rifugi','laghi'],
  passi:['passi','peaks','routes','rifugi','laghi','paesi'],
  laghi:['laghi','passi','peaks','routes','rifugi','paesi'],
  rifugi:['rifugi','bivacchi','paesi','routes','trekking','peaks'],
  bivacchi:['bivacchi','rifugi','trekking','routes','peaks','paesi'],
  paesi:['paesi','rifugi','routes','bivacchi','laghi','peaks'],
  falesie:['falesie','ferrate','paesi','rifugi','routes','peaks'],
  palestre:['palestre','falesie','paesi','sezioni-cai','routes','rifugi'],
  'sezioni-cai':['sezioni-cai','rifugi','trekking','paesi','routes','ferrate'],
};

export function ExploreNavigation({active,children,onModeChange}:{
  active:ExploreKind;children?:ReactNode;
  onModeChange?:(value:'routes'|'peaks')=>void;
}){
  const activate=(event:MouseEvent<HTMLAnchorElement>,kind:ExploreKind)=>{
    if(onModeChange && (kind==='routes'||kind==='peaks')){
      event.preventDefault();
      onModeChange(kind);
      window.history.replaceState(null,'',homeHref(kind==='routes'?'routes':'map'));
    }
  };
  const relevant=CONTEXTUAL_INDICES[active];
  const adjacent=EXPLORE_CATEGORIES.filter(item=>item.enabled&&relevant.includes(item.id));
  const other=EXPLORE_CATEGORIES.filter(item=>item.enabled&&!relevant.includes(item.id));
  const link=(category:typeof EXPLORE_CATEGORIES[number])=>
    <a key={category.id}
      className={active===category.id?'is-active':''}
      aria-current={active===category.id?'page':undefined}
      href={homeHref(category.hash)}
      onClick={event=>activate(event,category.id)}>
      {category.label}
    </a>;
  return <nav className="cb-browse-bar cb-contextual-index-nav" aria-label="Altri indici dell'Atlante">
    <div className="cb-browse-tabs" aria-label="Indici collegati">
      {adjacent.map(link)}
      <details className="cb-browse-more">
        <summary>Altri indici <span aria-hidden="true">＋</span></summary>
        <div className="cb-browse-more-links" aria-label="Tutti gli altri indici">{other.map(link)}</div>
      </details>
    </div>
    {children&&<div className="cb-browse-facets" aria-label="Filtri della categoria">{children}</div>}
  </nav>;
}
