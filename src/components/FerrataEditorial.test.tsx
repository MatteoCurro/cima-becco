import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,render,screen} from '@testing-library/react';
import {editorialSeedTag} from '../lib/atlasEditorialSeed.mjs';
import {FerrataPage} from './FerrataPage';
import {InfoPage} from './InfoPage';
import {AtlasEditorialPublished} from './AtlasEditorialPublished';
import {loadFerrataDossiers} from '../lib/ferrataRelease';
import {loadReviewedVieferrate} from '../lib/ferrataVieferrateReviewed';
import {useFerrataMappedGpx} from './FerrataMappedGpx';
import official from '../../public/data/atlas/ferrata-dossiers-v1.json';
import reviewed from '../../public/data/atlas/ferrata-vieferrate-reviewed-v1.json';

vi.mock('../lib/ferrataRelease',()=>({loadFerrataDossiers:vi.fn(),ferrataHref:(slug:string)=>'/ferrate/'+slug+'/'}));
vi.mock('../lib/ferrataVieferrateReviewed',()=>({loadReviewedVieferrate:vi.fn()}));
vi.mock('../lib/ferrataCortinaSources',()=>({cortinaSourceDocuments:[],cortinaSourceHref:()=>''}));
vi.mock('./SolarExposure',()=>({SolarExposure:()=>null}));
vi.mock('./AlpineAtlasMap',()=>({AlpineAtlasMap:()=>null}));
vi.mock('./FerrataIndexV1',()=>({FerrataIndexV1:()=>null}));
vi.mock('./FerrataMappedGpx',()=>({useFerrataMappedGpx:vi.fn(()=>null),FerrataGpxAction:({track}:any)=>track?<a href={track.href} download={track.filename}>Scarica GPX</a>:null}));
vi.mock('./AtlasCompletion',()=>({AtlasCompletionButton:()=>null,usePublicCompletionCounts:()=>new Map(),CompletionPeople:()=>null}));
vi.mock('../cimabecco-v1/AtlasShell',()=>({AtlasShell:({children}:any)=><>{children}</>}));
vi.mock('../cimabecco-v1/V1Navigation',()=>({V1Brand:()=>null,V1FloatingNavigation:()=>null}));
vi.mock('./StatisticsConsent',()=>({StatisticsPreferencesButton:()=>null}));
vi.mock('./ContactForm',()=>({ContactForm:()=>null}));
vi.mock('./SiteChrome',()=>({SiteHeader:()=>null,SiteFooter:()=>null}));
vi.mock('./AtlasRelated',()=>({AtlasRelated:()=>null}));
vi.mock('../cimabecco-v1/ThemedDetailLayout',async()=>{
 const {AtlasEditorialPublished}=await import('./AtlasEditorialPublished');
 return {ThemedDetailLayout:({children}:any)=><>{children}<AtlasEditorialPublished/></>};
});
vi.mock('../cimabecco-v1/DossierTemplate',()=>({DossierHero:({children,title}:any)=><><h1>{title}</h1>{children}</>}));

afterEach(()=>{
  cleanup();
  document.getElementById('cb-atlas-editorial-seed')?.remove();
  window.history.replaceState(null,'','/');
  vi.unstubAllGlobals();
});

const narrative='Relazione CMS già pubblicata, con contesto preciso.\n\nAvvicinamento e rientro documentati.\n\nSviluppo <tratto> & condizioni.';
const entries=[{entry:official.entities[0],legacy:[official.entities[0].shortSummary,official.entities[0].description,official.entities[0].approachDescription,official.entities[0].returnDescription]},
  {entry:reviewed.entities.find(e=>/astaldi/i.test(e.slug))!,legacy:null}];
for(const {entry,legacy} of entries)it('renders approved narrative on the actual dossier route '+entry.slug+' before the shard returns',async()=>{
  vi.mocked(useFerrataMappedGpx).mockReturnValue(legacy?{filename:'verified.gpx',href:'/data/verified.gpx',routes:[]}:null);
  vi.mocked(loadFerrataDossiers).mockResolvedValue(official.entities as any);
  vi.mocked(loadReviewedVieferrate).mockResolvedValue(reviewed.entities as any);
  const path='/ferrate/'+entry.slug+'/';
  window.history.replaceState(null,'',path);
  document.head.insertAdjacentHTML('beforeend',editorialSeedTag(path,{description:narrative}));
  vi.stubGlobal('fetch',vi.fn((url:string)=>url.includes('editorial-v2/')?new Promise<Response>(()=>{}):Promise.resolve(new Response('{}'))));
  render(<FerrataPage/>);
  await screen.findByText(narrative.split('\n\n')[0]);
  for(const text of narrative.split('\n\n'))expect(screen.getAllByText(text)).toHaveLength(1);
  for(const text of legacy??[('editorial' in entry?entry.editorial.summary:''),
    ('editorial' in entry?entry.editorial.ferrata:''),('editorial' in entry?entry.editorial.approach:''),('editorial' in entry?entry.editorial.return:'')]){
    expect(screen.queryByText(text)).toBeNull();
  }
  expect(screen.getAllByText(/Grado tecnico ferrata|Difficoltà · valore originale/).length).toBeGreaterThan(0);
  expect(screen.queryByText('FONTI E CREDITI')).toBeNull();
  expect(screen.queryByRole('heading',{name:'Descrizione'})).toBeNull();
  if(legacy)expect(screen.getByRole('link',{name:'Scarica GPX'}).getAttribute('href')).toBe('/data/verified.gpx');
  else expect(screen.queryByRole('link',{name:'Scarica GPX'})).toBeNull();
});

it('renders ferrata attribution and GPX licence on the central credits page',()=>{
  vi.stubGlobal('fetch',vi.fn(()=>Promise.resolve(new Response('{}'))));
  window.history.replaceState(null,'','/fonti-e-crediti/');
  render(<InfoPage page="data"/>);
  expect(screen.getByText('Ferrate e sentieri attrezzati')).toBeDefined();
  expect(screen.getByRole('link',{name:'VieFerrate.it'}).getAttribute('href')).toBe('https://www.vieferrate.it/');
  expect(screen.getByRole('link',{name:'Provincia autonoma di Trento · Tracciati alpini'})).toBeDefined();
  expect(screen.getByRole('link',{name:'CC0 1.0'}).getAttribute('href')).toBe('https://creativecommons.org/publicdomain/zero/1.0/');
});

it('retains the generic description fallback for a source-only Cortina page',()=>{
 const path='/ferrate/fonti/cortina/archivio-prova/';
 window.history.replaceState(null,'',path);
 document.head.insertAdjacentHTML('beforeend',editorialSeedTag(path,{description:'Nota documentale pubblicata.'}));
 vi.stubGlobal('fetch',vi.fn(()=>new Promise<Response>(()=>{})));
 render(<AtlasEditorialPublished/>);
 expect(screen.getByRole('heading',{name:'Descrizione'})).toBeDefined();
 expect(screen.getByText('Nota documentale pubblicata.')).toBeDefined();
});
