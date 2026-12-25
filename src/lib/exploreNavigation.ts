import { homeHref } from './navigation';

/** Sorgente unica delle categorie: menu, tab, URL e future estensioni. */
export type ActivityDirectoryKind = 'itinerari'|'sci-alpinismo'|'vie-alpinistiche'|'alpinisti';
export type ExploreKind = ActivityDirectoryKind|'corsi'|'news'|'routes'|'ferrate'|'peaks'|'passi'|'laghi'|'rifugi'|'bivacchi'|'paesi'|'trekking'|'falesie'|'palestre'|'sezioni-cai';
export const EXPLORE_CATEGORIES: ReadonlyArray<{
  id:ExploreKind;label:string;menuLabel:string;hash:string;enabled:boolean;group:'Percorsi'|'Luoghi'|'Arrampicata'|'Organizzazioni';
}> = [
  {id:'routes',label:'Rete sentieristica',menuLabel:'Rete sentieristica',hash:'routes',enabled:true,group:'Percorsi'},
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
// The network remains addressable, but is no longer a primary activity.
export const PRIMARY_EXPLORE_ITEMS = [
 ...ACTIVITY_DIRECTORIES.filter(c=>c.id==='itinerari').map(c=>({...c,href:activityDirectoryHref(c.path),enabled:true})),
 ...EXPLORE_CATEGORIES.filter(c=>c.id==='ferrate'||c.id==='trekking').map(c=>({...c,href:homeHref(c.hash)})),
 ...ACTIVITY_DIRECTORIES.filter(c=>c.id==='sci-alpinismo'||c.id==='vie-alpinistiche').map(c=>({...c,href:activityDirectoryHref(c.path),enabled:true})),
 ...EXPLORE_CATEGORIES.filter(c=>!['routes','ferrate','trekking'].includes(c.id)).map(c=>({...c,href:homeHref(c.hash)})),
 {id:'corsi' as const,label:'Corsi',menuLabel:'Corsi',group:'Organizzazioni' as const,href:homeHref('corsi'),enabled:true},
 {id:'news' as const,label:'News',menuLabel:'News',group:'Organizzazioni' as const,href:homeHref('news'),enabled:true},
 ...ACTIVITY_DIRECTORIES.filter(c=>c.id==='alpinisti').map(c=>({...c,href:activityDirectoryHref(c.path),enabled:true})),
];
export const exploreGroups = (['Percorsi','Luoghi','Arrampicata','Organizzazioni'] as const).map(title=>({
  title,items:PRIMARY_EXPLORE_ITEMS.filter(c=>c.group===title).map(c=>({label:c.menuLabel,href:c.enabled?c.href:null})),
}));
