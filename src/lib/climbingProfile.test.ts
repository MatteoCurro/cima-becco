import {describe,expect,it} from 'vitest';
import type {CuratedClimbingRow} from './climbingCurated';
import {parseCuratedClimbing} from './climbingCurated';
import {climbingIdFromPath,climbingIdFromRecordParam,climbingRecordPath} from './climbingPermalinks';
import {climbingGradeBand,climbingGradeCounts,climbingSectorEnvelope,gradeMatches,isClimbingDescendant,meanClimbingLength} from './climbingProfile';

const make=(kind:CuratedClimbingRow['kind'],id:string,parentId:string|null,extras:Partial<CuratedClimbingRow>={}):CuratedClimbingRow=>({
  id:'cragguide:'+id,kind,name:id,parentId,sourceProvider:'cragguide',
  sourceUrl:'https://crag.guide/crags/123',sourceOnly:false,...extras,
});
const site=make('site','rocca-pendice',null,{name:'Rocca Pendice',point:{lat:45.35,lon:11.66,method:'source_site_point',role:'site_location'}});
const a=make('sector','north',site.id,{point:{lat:45.35,lon:11.66,method:'source_parent_site_reference',role:'site_reference_not_sector',coordinateSourceKey:site.id}});
const b=make('sector','south',site.id,{point:{lat:45.35,lon:11.66,method:'source_parent_site_reference',role:'site_reference_not_sector',coordinateSourceKey:site.id}});
const r1=make('route','route-1',a.id,{gradeReported:'5c+',gradeSystemReported:'French',lengthReportedM:15,
  factProvenance:{lengthReportedM:{sourceProvider:'cragguide',sourceUrl:'https://crag.guide/crags/123',sourceEntityId:'route-1',method:'direct'}}});
const r2=make('route','route-2',a.id,{gradeReported:'7a',gradeSystemReported:'French'});
const r3=make('route','route-3',b.id,{gradeReported:'6a+',gradeSystemReported:'French'});

describe('G1 falesie',()=>{
  it('classifies four French sport climbing grade bands without treating YDS or bouldering as French sport grades',()=>{
    expect([r1,r2,r3].map(climbingGradeBand)).toEqual(['easy','hard','intermediate']);
    expect(climbingGradeBand(make('route','boulder',a.id,{gradeReported:'6a',gradeSystemReported:'Fontainebleau'}))).toBeNull();
    expect(climbingGradeBand(make('route','yds',a.id,{gradeReported:'5.10b',gradeSystemReported:'YDS'}))).toBeNull();
    expect(climbingGradeCounts([r1,r2,r3])).toEqual({easy:1,intermediate:1,hard:1,elite:0});
  });
  it('hides sectors with no matching graded routes, including nested descendants',()=>{
    const records=[site,a,b,r1,r2,r3],byId=new Map(records.map(r=>[r.id,r]));
    const filtered=records.filter(r=>r.kind==='route'&&gradeMatches(r,'hard'));
    const visible=[a,b].filter(s=>filtered.some(r=>isClimbingDescendant(r,s.id,byId)));
    expect(visible.map(r=>r.id)).toEqual([a.id]);
    expect(meanClimbingLength([r1,r2,r3])).toEqual({mean:15,sample:1});
  });
  it('derives graphic polygons only from actual documented route points',()=>{
    expect(climbingSectorEnvelope('north','Nord','#ffa000',[])).toBeNull();
    const envelope=climbingSectorEnvelope('north','Nord','#ffa000',[{lat:45.35,lon:11.65},{lat:45.3501,lon:11.6502}]);
    expect(envelope?.coordinates.length).toBeGreaterThan(16);
    expect(envelope?.coordinates[0]).toEqual(envelope?.coordinates.at(-1));
  });
  it('supports stable real site paths and no-deep-404 query links for routes',()=>{
    const path=climbingRecordPath(site);
    expect(path.startsWith('falesie/rocca-pendice-')).toBe(true);
    expect(climbingIdFromPath([site],'/'+path,'/')).toBe(site.id);
    expect(climbingRecordPath(r1)).toContain('falesie/?record=');
    expect(climbingRecordPath(r1)).not.toContain('cragguide');
    expect(climbingRecordPath(site)).not.toContain('cragguide');
    expect(climbingRecordPath(site)).not.toContain('osm');
    expect(climbingIdFromRecordParam([r1],new URLSearchParams(climbingRecordPath(r1).split('?')[1]).get('record'))).toBe(r1.id);
    expect(climbingIdFromRecordParam([r1],r1.id)).toBe(r1.id);
  });
  it('rejects inherited GPS coordinates on routes but allows own documented coordinates',()=>{
    const wrapper=(route:CuratedClimbingRow)=>({
      schema:'cimabecco.climbing-curated-public.v1',qualityGate:'G1',
      publicationEnabled:true,seoIndexable:false,individualSeoPagesEnabled:false,
      heldForPrivateReviewCount:0,records:[site,route],counts:{site:1,route:1},
    });
    const exact=make('route','own-route',site.id,{point:{lat:45.3505,lon:11.6605,method:'source_own_route_point',
      role:'route_source_point_not_verified_start',coordinateSourceKey:'cragguide:own-route'}});
    expect(parseCuratedClimbing(wrapper(exact)).records).toHaveLength(2);
    expect(()=>parseCuratedClimbing(wrapper({...exact,point:{...exact.point!,role:'site_reference_not_sector'}})))
      .toThrow('Punto via non documentato');
  });
});
