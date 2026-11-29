import {describe,expect,it} from 'vitest';
import {climbingRouteTechnicalFacts,climbingCragTechnicalFacts,
  sourceWallHeightM,sourceBaseElevationM,sourceBoltsCount,
  sourcePitchesCount,summarizeClimbingCragRoutes,
  sourceClimbingHazards} from './climbingTechnicalMetadata';
import type {ClimbingOsmInventoryRecord} from './climbingRichSources';

const src=(sourceKind:ClimbingOsmInventoryRecord['sourceKind'],
  tags:Record<string,string>={},grade:string|null=null,
  lengthMin:number|null=null,lengthMax:number|null=null)=>({
  sourceKind,originalSourceTags:tags,
  lengthMinReportedM:lengthMin,lengthMaxReportedM:lengthMax,
  gradeReported:grade,gradeSystemReported:grade?'french':null,
});

describe('source-only climbing details for every crag and route',()=>{
  it('separates wall height from route length and source elevation',()=>{
    const crag=src('crag',{'height':'35 m','ele':'1145','climbing:rock':'limestone',
      'climbing:orientation':'SW'});
    expect(sourceWallHeightM(crag)).toBe(35);
    expect(sourceBaseElevationM(crag)).toBe(1145);
    const summary=summarizeClimbingCragRoutes([src('route',{},'6a',22,24)]);
    const fields=climbingCragTechnicalFacts(crag,summary,null);
    expect(fields.find(f=>f.label==='Altezza della parete')?.value).toContain('35 m');
    expect(fields.find(f=>f.label==='Lunghezze delle vie censite')?.value).toContain('22–24 m');
    expect(fields.find(f=>f.label==='Roccia / litologia')?.value).toBe('limestone');
    expect(fields.find(f=>f.label==='Esposizione / orientamento')?.value).toBe('SW');
    // Node's ICU data can render Italian grouping with or without separators.
    expect(fields.find(f=>f.label==='Quota indicata da OSM')?.value?.replace(/\D/g,''))
      .toContain('1145');
  });
  it('keeps missing heights and grades missing, not zero or guessed',()=>{
    const crag=src('crag',{});
    const fields=climbingCragTechnicalFacts(crag,summarizeClimbingCragRoutes([]),null);
    expect(fields.find(f=>f.label==='Altezza della parete')?.value).toBe('Non censito');
    expect(fields.find(f=>f.label==='Vie censite con relazione OSM')?.value).toBe('0');
    expect(sourceWallHeightM(crag)).toBeNull();
    expect(sourceBaseElevationM(crag)).toBeNull();
  });
  it('reads only documented pitch and bolt counts and never infers quickdraws',()=>{
    const route=src('route',{'climbing:bolts':'11','climbing:pitches':'3',
      'climbing:sport':'yes','climbing:bolted':'yes'},'6c+',44,60);
    expect(sourceBoltsCount(route)).toBe(11);
    expect(sourcePitchesCount(route)).toBe(3);
    const fields=climbingRouteTechnicalFacts(route);
    expect(fields.find(f=>f.label==='Tiri dichiarati')?.value).toBe('3');
    expect(fields.find(f=>f.label==='Punti fissi dichiarati')?.value).toBe('11 spit');
    expect(fields.find(f=>f.label==='Rinvii consigliati')?.value).toBe('Non censito');
    expect(fields.find(f=>f.label==='Stile di arrampicata')?.value).toContain('Sportiva');
    expect(fields.find(f=>f.label==='Lunghezza della via')?.value).toBe('44–60 m');
  });
  it('does not treat a bolted=yes flag as a number of spit',()=>{
    const route=src('route',{'climbing:bolted':'yes','climbing:bolts':'several',
      'climbing:pitches':'unknown'});
    expect(sourceBoltsCount(route)).toBeNull();
    expect(sourcePitchesCount(route)).toBeNull();
    const fields=climbingRouteTechnicalFacts(route);
    expect(fields.find(f=>f.label==='Punti fissi dichiarati')?.value).toBe('Non censito');
  });
  it('never fuses different grade systems or treats route lengths as wall height',()=>{
    const f=src('route',{},'6b',20,25);
    const u=src('route',{},'5.10b',null,12);
    const n=src('route');
    const summary=summarizeClimbingCragRoutes([f,{...u,gradeSystemReported:'yds'},n]);
    expect(summary.routesCensused).toBe(3);
    expect(summary.routesGraded).toBe(2);
    expect(summary.routesWithoutGrade).toBe(1);
    expect(summary.shortestCensusedRouteM).toBe(12);
    expect(summary.longestCensusedRouteM).toBe(25);
    expect(summary.gradeGroups).toHaveLength(2);
    expect(summary.gradeGroups.find(g=>g.grade==='5.10b')?.scale).toBe('yds');
  });
  it('shows source-identified rockfall and bad protection without declaring current conditions',()=>{
    const route=src('route',{'climbing:hazard:rockfall_zone':'yes',
      'climbing:hazard:bad_protection':'yes','climbing:hazard:loose_rock':'no'});
    const hazards=sourceClimbingHazards(route);
    expect(hazards.map(x=>x.tag)).toEqual([
      'climbing:hazard:bad_protection','climbing:hazard:rockfall_zone']);
    expect(hazards.every(x=>x.reported==='yes')).toBe(true);
    expect(sourceClimbingHazards(src('route'))).toEqual([]);
  });
  it('keeps original OSM crag grade ranges and inclination separate from imported route grades',()=>{
    const crag=src('crag',{'climbing:grade:french:min':'5a',
      'climbing:grade:french:max':'7b',
      'climbing:inclination:slab':'yes',
      'climbing:multipitch':'9'});
    const facts=climbingCragTechnicalFacts(crag,summarizeClimbingCragRoutes([]),null);
    expect(facts.find(f=>f.label==='Intervalli di gradi dichiarati dalla fonte')?.value)
      .toContain('french: 5a – 7b');
    expect(facts.find(f=>f.label==='Inclinazioni riportate')?.value).toContain('Placca');
    expect(facts.find(f=>f.label==='Vie multipitch dichiarate')?.value).toBe('9');
    expect(facts.find(f=>f.label==='Gradi documentati')?.value).toBe('0 combinazioni');
  });
  it('does not interpret malformed values as climbing facts',()=>{
    const crag=src('crag',{'ele':'1,400m approx','height':'30-100',
      'climbing:orientation':'S'});
    expect(sourceWallHeightM(crag)).toBeNull();
    expect(sourceBaseElevationM(crag)).toBeNull();
    expect(climbingCragTechnicalFacts(crag,summarizeClimbingCragRoutes([]),null)
      .find(f=>f.label==='Esposizione / orientamento')?.value).toBe('S');
  });
});
