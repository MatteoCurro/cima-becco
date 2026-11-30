import {describe,expect,it} from 'vitest';
import {preflightClimbingIdentityMerge,readCanonicalAliases,
  resolveClimbingCanonicalRedirect,type ClimbingIdentityMerge,
  type ClimbingCanonicalAlias} from './climbingIdentityMerge';
import type {CuratedClimbingRow} from './climbingCurated';
import type {ClimbingState} from './climbingContributions';

const SOURCE='community:site:aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa';
const TARGET='cragguide:/crags/rocca-pendice';
const PATH='/falesie/rocca-pendice/';
const site:CuratedClimbingRow={
  id:TARGET,kind:'site',name:'Rocca Pendice',parentId:null,
  sourceProvider:'cragguide',sourceOnly:false,
  sourceUrl:'https://crag.guide/crags/123',
  point:{lat:45.301,lon:11.801,role:'site_reference',method:'source'},
};
const state:ClimbingState={
  entity_id:SOURCE,entity_kind:'site',version:3,
  facts:{name:'Rócca Pèndice',latitude:45.3011,longitude:11.8011},
  updated_at:'2026-11-30T20:00:00Z',
};
const alias:ClimbingIdentityMerge={
  id:'00000000-0000-4000-8000-000000000001',
  source_id:SOURCE,target_id:TARGET,entity_kind:'site',
  source_version:3,status:'approved',
  evidence_url:'https://www.openstreetmap.org/node/1234',
  reason:'Nomi e schede verificati manualmente nella fonte',
  author_id:null,reviewer_id:null,reviewer_note:'Identità verificata',
  target_path:PATH,target_name:'Rocca Pendice',
  reviewed_at:'2026-11-30T21:00:00Z',created_at:'2026-11-30T20:00:00Z',
};
const publicAlias:ClimbingCanonicalAlias={
  source_id:SOURCE,target_id:TARGET,entity_kind:'site',
  source_version:3,target_name:'Rocca Pendice',
  target_path:PATH,merge_id:alias.id,reviewed_at:'2026-11-30T21:00:00Z',
};
const input=(overrides:Record<string,unknown>={})=>({
  sourceId:SOURCE,targetId:TARGET,kind:'site' as const,
  catalog:[site],states:[state],currentMerges:[],
  canonicalPath:(id:string)=>id===TARGET?PATH:null,
  ...overrides,
});
describe('M5 identity review preflight — never a destructive G1 merge',()=>{
  it('only allows community source -> exact existing G1 same-kind destination',()=>{
    const plan=preflightClimbingIdentityMerge(input());
    expect(plan.blockers).toEqual([]);
    expect(plan.canPropose).toBe(true);
    expect(plan.sourceVersion).toBe(3);
    expect(plan.targetPath).toBe(PATH);
    expect(plan.warnings.some(w=>w.includes('indizio'))).toBe(true);
    expect(preflightClimbingIdentityMerge(input({
      sourceId:TARGET,targetId:SOURCE,
    })).canPropose).toBe(false);
    expect(preflightClimbingIdentityMerge(input({targetId:'cragguide:site:999'}))
      .canPropose).toBe(false);
    expect(preflightClimbingIdentityMerge(input({
      targetId:'cragguide:/crags/rocca-pendice/settore-a',
    })).canPropose).toBe(false);
    expect(preflightClimbingIdentityMerge(input({kind:'route'})).canPropose).toBe(false);
  });
  it('refuses dependent child entities and concurrent pending or active alias',()=>{
    const children=[state,{...state,
      entity_id:'community:sector:bbbbbbbb-1111-4111-8111-bbbbbbbbbbbb',
      entity_kind:'sector' as const,version:1,
      facts:{name:'Settore Alto',parentId:SOURCE}}];
    const plan=preflightClimbingIdentityMerge(input({states:children}));
    expect(plan.canPropose).toBe(false);
    expect(plan.linkedCommunityChildren).toHaveLength(1);
    expect(preflightClimbingIdentityMerge(input({
      currentMerges:[{...alias,status:'pending'}],
    })).canPropose).toBe(false);
  });
  it('documents contradictory technical facts, never transfers them to G1',()=>{
    const route={...site,id:'cragguide:route:9',kind:'route' as const,
      parentId:TARGET,point:undefined,
      gradeReported:'6b',lengthReportedM:22,
      factProvenance:{lengthReportedM:{sourceProvider:'cragguide' as const,
        sourceUrl:'https://crag.guide/crags/123',sourceEntityId:'route9',
        method:'source_original'}}};
    const s={...state,
      entity_id:'community:route:cccccccc-1111-4111-8111-cccccccccccc',
      entity_kind:'route' as const,
      facts:{name:'Via Blu',gradeReported:'6a',lengthReportedM:18}};
    const plan=preflightClimbingIdentityMerge(input({
      sourceId:s.entity_id,targetId:route.id,kind:'route',
      states:[s],catalog:[site,route],
      canonicalPath:(id:string)=>id===route.id?'/falesie/rocca-pendice/vie/via-blu/':PATH,
    }));
    expect(plan.canPropose).toBe(false); // Community route navigation isn't released.
    expect(plan.blockers.some(b=>b.includes('solo le falesie'))).toBe(true);
    expect(plan.warnings.filter(w=>w.includes('Dati divergenti')).length).toBeGreaterThan(0);
    expect(route.gradeReported).toBe('6b');
    expect(route.lengthReportedM).toBe(22);
  });
  it('redirects only an approved same-version alias with canonical permalink',()=>{
    const links=(id:string)=>id===TARGET?PATH:null;
    const valid=readCanonicalAliases([publicAlias],[site],[state]);
    expect(resolveClimbingCanonicalRedirect(SOURCE,valid,links)).toBe(PATH);
    expect(readCanonicalAliases([],[site],[state]).size).toBe(0);
    expect(readCanonicalAliases([publicAlias],[site],[{...state,version:4}]).size).toBe(0);
    expect(resolveClimbingCanonicalRedirect(SOURCE,valid,()=>'/falesie/renamed/')).toBeNull();
    expect(readCanonicalAliases([{...publicAlias,target_id:'cragguide:site:missing'}],[site],[state]).size).toBe(0);
  });
  it('does not rewrite source history, private user data or a G1 ID in preflight',()=>{
    const before=JSON.stringify({site,state});
    preflightClimbingIdentityMerge(input());
    expect(JSON.stringify({site,state})).toBe(before);
  });
});
