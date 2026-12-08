import { homeHref } from './navigation';

/** Sorgente unica delle categorie: menu, tab, URL e future estensioni. */
export type ExploreKind = 'routes'|'ferrate'|'peaks'|'passi'|'laghi'|'rifugi'|'bivacchi'|'paesi'|'trekking'|'falesie'|'palestre'|'sezioni-cai'|'alpinisti';
export const EXPLORE_CATEGORIES: ReadonlyArray<{
  id:ExploreKind;label:string;menuLabel:string;hash:string;enabled:boolean;group:'Percorsi'|'Luoghi'|'Arrampicata'|'Organizzazioni';
}> = [
  {id:'routes',label:'Sentieri',menuLabel:'Sentieri ed escursioni',hash:'routes',enabled:true,group:'Percorsi'},
  {id:'ferrate',label:'Ferrate',menuLabel:'Vie ferrate · dossier verificati',hash:'ferrate',enabled:true,group:'Percorsi'},
  {id:'trekking',label:'Trekking',menuLabel:'Trekking e Alte Vie',hash:'atlante/trekking',enabled:true,group:'Percorsi'},
  {id:'peaks',label:'Cime',menuLabel:'Cime e montagne',hash:'map',enabled:true,group:'Luoghi'},
  {id:'passi',label:'Passi',menuLabel:'Passi e valichi',hash:'passi',enabled:true,group:'Luoghi'},
  {id:'laghi',label:'Laghi',menuLabel:'Laghi e invasi',hash:'laghi',enabled:true,group:'Luoghi'},
  {id:'rifugi',label:'Rifugi',menuLabel:'Rifugi',hash:'rifugi',enabled:true,group:'Luoghi'},
  {id:'bivacchi',label:'Bivacchi',menuLabel:'Bivacchi',hash:'bivacchi',enabled:true,group:'Luoghi'},
  {id:'paesi',label:'Paesi',menuLabel:'Paesi di montagna',hash:'paesi',enabled:true,group:'Luoghi'},
  {id:'falesie',label:'Falesie',menuLabel:'Falesie · mappa delle fonti',hash:'falesie',enabled:true,group:'Arrampicata'},
  {id:'palestre',label:'Palestre',menuLabel:'Palestre di arrampicata',hash:'palestre',enabled:true,group:'Arrampicata'},
  ...(import.meta.env.VITE_ALPINISM_PREVIEW === 'true' ? [{id:'alpinisti' as const,label:'Alpinisti',menuLabel:'Alpinisti e storia',hash:'alpinisti',enabled:true,group:'Arrampicata' as const}] : []),
  {id:'sezioni-cai',label:'Sezioni CAI',menuLabel:'Sezioni CAI · corsi e notizie',hash:'sezioni-cai',enabled:true,group:'Organizzazioni'},
];
export const exploreGroups = (['Percorsi','Luoghi','Arrampicata','Organizzazioni'] as const).map(title=>({
  title,items:EXPLORE_CATEGORIES.filter(category=>category.group===title).map(category=>({
    label:category.menuLabel,href:category.enabled?homeHref(category.hash):null,
  })),
}));
