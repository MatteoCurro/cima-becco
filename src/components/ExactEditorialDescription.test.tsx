import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,render,screen} from '@testing-library/react';
import {editorialSeedTag} from '../lib/atlasEditorialSeed.mjs';
import {ThemedDetailLayout} from '../cimabecco-v1/ThemedDetailLayout';
import {DossierPageShell} from '../cimabecco-v1/DossierPageShell';
import {useExactEditorialDescription,ExactEditorialDescription} from './ExactEditorialDescription';
import type {ExploreKind} from '../lib/exploreNavigation';
vi.mock('../cimabecco-v1/AtlasShell',()=>({AtlasShell:({children}: any)=><>{children}</>}));
vi.mock('../cimabecco-v1/V1Navigation',()=>({V1Brand:()=>null,V1FloatingNavigation:()=>null}));
vi.mock('../lib/atlasRelationPreview',()=>({AtlasRelationPreviewProvider:({children}: any)=><>{children}</>}));
vi.mock('./GenericCommunityPhotoSection',()=>({GenericCommunityPhotoSection:()=>null}));
vi.mock('./CanonicalPublishedNote',()=>({CanonicalPublishedNote:()=>null}));
vi.mock('./CanonicalFavorite',()=>({CanonicalFavoriteButton:()=>null}));
vi.mock('../lib/canonicalFavorites',()=>({canonicalFavoritesEnabled:()=>false}));
vi.mock('./AtlasRelated',()=>({AtlasRelated:()=>null}));
const narrative='Primo paragrafo approvato <territorio>.\n\nSecondo paragrafo completo.';
function Detail({category,path,kind}:{category:string;path:string;kind:ExploreKind}){
 const approved=useExactEditorialDescription(category,path);
 if(kind==='routes')return <DossierPageShell category="routes" stage={null} editorialDescriptionInBody={Boolean(approved)}>
  <section id="main-narrative"><ExactEditorialDescription data={approved} fallback={<p>Vecchio testo</p>}/></section>
 </DossierPageShell>;
 return <ThemedDetailLayout category={kind} backHref="/" backLabel="Indice" sidebar={null} sidebarLabel="Mappa" editorialDescriptionInBody={Boolean(approved)}>
  <section id="main-narrative"><ExactEditorialDescription data={approved} fallback={<p>Vecchio testo</p>}/></section>
 </ThemedDetailLayout>;
}
afterEach(()=>{cleanup();document.getElementById('cb-atlas-editorial-seed')?.remove();window.history.replaceState(null,'','/');vi.unstubAllGlobals();});
const cases:[ExploreKind,string,string][]=[['routes','trail','/route/osm-hiking-123/'],['laghi','lake','/laghi/prova/'],['passi','pass','/passi/prova/'],['itinerari','itinerary','/itinerari/prova/'],['sci-alpinismo','ski','/sci-alpinismo/prova/'],['vie-alpinistiche','alpine','/vie-alpinistiche/prova/'],['trekking','trek','/trekking/prova/'],['trekking','trek','/trekking/prova/tappa-1/']];
for(const [kind,category,path] of cases)it('renders once via the exact-path seed before network completion '+path,()=>{
 window.history.replaceState(null,'',path);
 document.head.insertAdjacentHTML('beforeend',editorialSeedTag(path,{description:narrative}));
 vi.stubGlobal('fetch',vi.fn(()=>new Promise<Response>(()=>{})));
 render(<Detail category={category} kind={kind} path={path}/>);
 for(const text of narrative.split('\n\n')){
  const nodes=screen.getAllByText(text);expect(nodes).toHaveLength(1);
  expect(nodes[0].closest('#main-narrative')).not.toBeNull();
 }
 expect(screen.queryByText('Vecchio testo')).toBeNull();
 expect(screen.queryByRole('heading',{name:'Descrizione'})).toBeNull();
});
it('keeps generic overlay if the detailed record does not match the current path',()=>{
 const path='/laghi/identificati/prova/';
 window.history.replaceState(null,'',path);
 document.head.insertAdjacentHTML('beforeend',editorialSeedTag(path,{description:'Nota documentale pubblicata'}));
 vi.stubGlobal('fetch',vi.fn(()=>new Promise<Response>(()=>{})));
 render(<Detail category="lake" kind="laghi" path="/laghi/prova/"/>);
 expect(screen.getByText('Vecchio testo')).toBeDefined();
 expect(screen.getByRole('heading',{name:'Descrizione'})).toBeDefined();
 expect(screen.getByText('Nota documentale pubblicata')).toBeDefined();
});
