import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,render,screen} from '@testing-library/react';
import {VenueDetail} from './VenueDetail';
import {editorialSeedTag} from '../lib/atlasEditorialSeed.mjs';
import type {Venue} from '../types';

vi.mock('../cimabecco-v1/DossierPageShell',async()=>{
 const {AtlasEditorialPublished}=await import('./AtlasEditorialPublished');
 return {DossierPageShell:({children}:any)=><>{children}<AtlasEditorialPublished/></>};
});
vi.mock('./AtlasRelated',()=>({AtlasRelated:()=>null}));
vi.mock('./SiteChrome',()=>({SiteHeader:()=>null,SiteFooter:()=>null}));
vi.mock('./MiniMap',()=>({MiniMap:()=>null}));
vi.mock('./SummitConnections',()=>({SummitConnections:()=>null}));
vi.mock('./SummitGeography',()=>({SummitGeography:()=>null}));
vi.mock('./AtlasDossierBlocks',()=>({AtlasDossierBlocks:()=>null}));
vi.mock('./OpenSourceNotice',()=>({OpenSourceBadge:()=>null}));
vi.mock('./useReveal',()=>({useReveal:()=>{}}));
vi.mock('./SearchBar',()=>({SearchBar:()=>null,SiteSearch:()=>null,SEARCH_OPENS_MAP:()=>{}}));
vi.mock('./VenueCard',()=>({downloadRoute:()=>{}}));
vi.mock('./ReportModal',()=>({FlagIcon:()=>null,LinkIcon:()=>null,PlusIcon:()=>null,ReportModal:()=>null}));
vi.mock('../lib/auth',()=>({useAuthUser:()=>null}));
vi.mock('../lib/api',()=>({combinedRating:()=>({average:0,count:0}),fetchPhotos:async()=>[],fetchReviews:async()=>[],errorText:String,submitPhoto:()=>{},submitReview:()=>{}}));
vi.mock('../lib/wiki',()=>({commonsPhotos:async()=>[],generatedDescription:async()=>null,wikiSummary:async()=>null}));
vi.mock('../lib/conditions',()=>({venueConditions:async()=>null,directionsUrl:()=>'/'}));
vi.mock('../lib/worldPeaks',()=>({isWorldPeakSlug:()=>true,loadPeakPhotos:async()=>new Map()}));
vi.mock('./UnitsContext',()=>({useUnits:()=>({height:(v:number)=>v+' m',distance:(v:number)=>v+' m'})}));

afterEach(()=>{
 cleanup();document.getElementById('cb-atlas-editorial-seed')?.remove();
 window.history.replaceState(null,'','/');vi.unstubAllGlobals();
});

const narrative='La montagna descritta nel CMS, con contesto specifico.\n\nSecondo paragrafo della cima.';
const base:Venue={id:'exact',slug:'gn7627727-45x10',name:'Achternock',type:'hill',lat:46.90926,lng:12.03084,summitM:2667,gainM:null,elevationSource:'community',routeSlugs:[],
 sourceIds:{wikidataVerifiedBy:'P1566+P625',geonames:'7627727'},textSources:[{sourceId:'wikipedia:it:example',text:'Vecchia descrizione geografica',sourceUrl:'https://it.wikipedia.org/wiki/Cima_delle_Otto',licence:'CC BY-SA 3.0'}],shortSummary:'Vecchio riepilogo'};
function mount(venue:Venue){
 vi.stubGlobal('matchMedia',vi.fn(()=>({matches:false,addEventListener:()=>{},removeEventListener:()=>{}})));
 vi.stubGlobal('fetch',vi.fn(()=>new Promise<Response>(()=>{})));
 return render(<VenueDetail venue={venue} routes={[]} allVenues={[]} onShowOnMap={()=>{}} isFavorite={false} onToggleFavorite={()=>{}} onRemoveLocalRoute={()=>{}}/>);
}
for(const [path,venue,legacy] of [['/cime/achternock/',base,'Vecchia descrizione geografica'],['/cime/c2c-exact/',{...base,id:'c2c:waypoint:1',slug:'c2c-1',sourceIds:{camptocamp:'1'},textSources:[],shortSummary:'Vecchio C2C'},'Vecchio C2C']] as [string,Venue,string][])it('uses the seed in the actual summit dossier '+path,()=>{
 window.history.replaceState(null,'',path);
 document.head.insertAdjacentHTML('beforeend',editorialSeedTag(path,{description:narrative}));
 mount(venue);
 for(const text of narrative.split('\n\n')){
  const nodes=screen.getAllByText(text);expect(nodes).toHaveLength(1);
  expect(nodes[0].closest('#cb-venue-about')).not.toBeNull();
 }
 expect(screen.queryByText(legacy)).toBeNull();
 expect(screen.queryByRole('heading',{name:'Descrizione'})).toBeNull();
});
it('keeps verified legacy summary outside the matching canonical seed',()=>{
 window.history.replaceState(null,'','/cime/achternock/');
 document.head.insertAdjacentHTML('beforeend',editorialSeedTag('/cime/other/',{description:narrative}));
 mount(base);expect(screen.getByText('Vecchia descrizione geografica')).toBeDefined();
 expect(screen.queryByText(narrative.split('\n\n')[0])).toBeNull();
});
