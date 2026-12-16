import { homeHref } from './navigation';

/** Sorgente unica delle categorie: menu, tab, URL e future estensioni. */
export type ActivityDirectoryKind = 'itinerari'|'sci-alpinismo'|'vie-alpinistiche'|'alpinisti';
export type ExploreKind = ActivityDirectoryKind|'routes'|'ferrate'|'peaks'|'passi'|'laghi'|'rifugi'|'bivacchi'|'paesi'|'trekking'|'falesie'|'palestre'|'sezioni-cai';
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
  {id:'sezioni-cai',label:'Sezioni CAI',menuLabel:'Sezioni CAI · corsi e notizie',hash:'sezioni-cai',enabled:true,group:'Organizzazioni'},
];
// Canonical activity indices use the shared index shell and navigation.
export const ACTIVITY_DIRECTORIES = [
 {id:'itinerari',label:'Itinerari',menuLabel:'Itinerari escursionistici',path:'itinerari/',group:'Percorsi'},
 {id:'sci-alpinismo',label:'Scialpinismo',menuLabel:'Scialpinismo',path:'sci-alpinismo/',group:'Percorsi'},
 {id:'vie-alpinistiche',label:'Vie alpinistiche',menuLabel:'Vie alpinistiche',path:'vie-alpinistiche/',group:'Percorsi'},
 {id:'alpinisti',label:'Alpinisti',menuLabel:'Alpinisti e storia',path:'alpinisti/',group:'Luoghi'}
] as const;
export const activityDirectoryHref=(path:string)=>homeHref()+path;
export const isActivityDirectoryKind=(value:string):value is ActivityDirectoryKind=>ACTIVITY_DIRECTORIES.some(category=>category.id===value);
export const exploreGroups = (['Percorsi','Luoghi','Arrampicata','Organizzazioni'] as const).map(title=>({
  title,items:[...ACTIVITY_DIRECTORIES.filter(category=>category.group===title).map(category=>({label:category.menuLabel,href:activityDirectoryHref(category.path)})),...EXPLORE_CATEGORIES.filter(category=>category.group===title).map(category=>({
    label:category.menuLabel,href:category.enabled?homeHref(category.hash):null,
  }))],
}));
