import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {ClimbingCuratedPage} from './ClimbingCuratedPage';

// The production MapLibre component reframes its camera when these arrays
// change identity. Capture real props without relying on third-party tiles.
const captured=vi.hoisted(()=>({
  mapProps:[] as Array<{
    places:unknown;
    naturalPoints:unknown;
    highlightedNaturalSlug?:string|null;
    onNaturalHover?:(slug:string|null)=>void;
  }>,
}));
vi.mock('./AlpineAtlasMap',()=>({
  AlpineAtlasMap:(props:typeof captured.mapProps[number])=>{
    captured.mapProps.push(props);
    return null;
  },
}));
vi.mock('../lib/climbingCurated',()=>({
  loadCuratedClimbing:()=>Promise.resolve({
    schema:'cimabecco.climbing-curated-public.v1',
    qualityGate:'G1',publicationEnabled:true,seoIndexable:false,
    individualSeoPagesEnabled:false,heldForPrivateReviewCount:0,
    counts:{site:1,sector:0,subsector:0,route:0},
    records:[{
      id:'cragguide:site:1',kind:'site',name:'Rocca Pendice',
      parentId:null,sourceProvider:'cragguide',
      sourceUrl:'https://crag.guide/crags/1',sourceOnly:false,
      point:{lat:45.31,lon:11.76,method:'source',role:'site_reference'},
    }],
  }),
}));
vi.mock('../lib/climbingPhotoTopos',()=>({
  loadApprovedTopos:()=>Promise.resolve({photos:[]}),
  commonsPhotoSrc:()=>null,
}));
vi.mock('../lib/climbingRouteGeo',()=>({
  loadClimbingRouteGeo:()=>Promise.resolve({points:[]}),
}));
vi.mock('../lib/alpinePlaces',()=>({
  loadAlpinePlaces:()=>Promise.resolve({places:[]}),
}));
vi.mock('../lib/climbingCoverPhotos',()=>({
  loadApprovedClimbingCovers:()=>Promise.resolve({photos:[]}),
  coverSrc:()=>null,
}));
vi.mock('../lib/climbingContributions',()=>({
  readClimbingCommunitySites:()=>Promise.resolve([]),
}));
vi.mock('./SiteChrome',()=>({SiteHeader:()=>null,SiteFooter:()=>null}));
vi.mock('./ExploreNavigation',()=>({ExploreNavigation:()=>null}));
vi.mock('./ClimbingContributionPanel',()=>({ClimbingContributionPanel:()=>null}));
vi.mock('./ClimbingCuratedDossier',()=>({ClimbingCuratedDossier:()=>null}));
vi.mock('./ClimbingCommunityDossier',()=>({ClimbingCommunityDossier:()=>null}));
vi.mock('./ClimbingVectorCover',()=>({ClimbingVectorCover:()=>null}));
vi.mock('./AuthModal',()=>({AuthModal:()=>null}));
vi.mock('./FaIcon',()=>({FaIcon:()=>null}));

afterEach(()=>{cleanup();captured.mapProps.length=0;});

describe('M2 map camera stability',()=>{
  it('preserves place and point array identities for both directions of hover',async()=>{
    window.history.replaceState(null,'','/falesie/');
    render(<ClimbingCuratedPage/>);
    const heading=await screen.findByRole('heading',{name:'Rocca Pendice'});
    await waitFor(()=>expect(captured.mapProps.length).toBeGreaterThan(0));
    const baseline=captured.mapProps.at(-1)!;
    expect(baseline.naturalPoints).toHaveLength(1);
    const beforeHover=captured.mapProps.length;
    const card=heading.closest('article');
    expect(card).not.toBeNull();
    fireEvent.mouseEnter(card!);
    await waitFor(()=>expect(captured.mapProps.length).toBeGreaterThan(beforeHover));
    const afterCardHover=captured.mapProps.at(-1)!;
    expect(afterCardHover.highlightedNaturalSlug).toBe('cragguide:site:1');
    expect(afterCardHover.naturalPoints).toBe(baseline.naturalPoints);
    expect(afterCardHover.places).toBe(baseline.places);

    const beforeMapHover=captured.mapProps.length;
    act(()=>afterCardHover.onNaturalHover?.(null));
    await waitFor(()=>expect(captured.mapProps.length).toBeGreaterThan(beforeMapHover));
    const afterMapHover=captured.mapProps.at(-1)!;
    expect(afterMapHover.naturalPoints).toBe(baseline.naturalPoints);
    expect(afterMapHover.places).toBe(baseline.places);
  });
});
