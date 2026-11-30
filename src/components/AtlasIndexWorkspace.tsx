import type { ReactNode } from 'react';

/** Shell comune agli indici: le categorie cambiano solo i contenuti, mai la griglia. */
export function AtlasIndexWorkspace({children,mobileTab}:{children:ReactNode;mobileTab:'list'|'map'}){
  return <main className={'cb-explore-workspace cb-explore-mobile-'+mobileTab}>{children}</main>;
}

/** L'unico switch mobile Elenco/Mappa per tutti gli indici dell'Atlante. */
export function AtlasIndexMobileSwitch({mobileTab,onChange}:{
  mobileTab:'list'|'map';onChange:(value:'list'|'map')=>void;
}){
  return <div className="cb-explore-mobile-switch" role="group" aria-label="Visualizzazione">
    <button type="button" aria-pressed={mobileTab==='list'} onClick={()=>onChange('list')}>Elenco</button>
    <button type="button" aria-pressed={mobileTab==='map'} onClick={()=>onChange('map')}>Mappa</button>
  </div>;
}
