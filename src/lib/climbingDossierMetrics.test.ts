import {describe,it,expect} from 'vitest';
import {buildClimbingPermalinks,climbingSlug} from './climbingPermalinks.mjs';
import {climbingChildren,gradeDistribution,independentlyMapped,routeLengthSummary} from './climbingDossierMetrics';
import type {CuratedClimbingRow} from './climbingCurated';
const row=(id:string,kind:CuratedClimbingRow['kind'],name:string,parentId:string|null,
  extras:Partial<CuratedClimbingRow>={}):CuratedClimbingRow=>({
    id,kind,name,parentId,sourceProvider:'cragguide',sourceUrl:'https://crag.guide/crags/1',
    sourceOnly:false,...extras
  });
const rows=[
  row('cragguide:site1','site','Rocca Pendice',null,{point:{lat:45.3,lon:11.8,method:'source',role:'site'}}),
  row('cragguide:sec1','sector','Parete Est','cragguide:site1',{
    point:{lat:45.3,lon:11.8,method:'source_parent_site_reference',
      role:'site_reference_not_sector',coordinateSourceKey:'cragguide:site1'}}),
  row('cragguide:sec2','sector','Parete Ovest','cragguide:site1'),
  row('cragguide:route1','route','Prima via','cragguide:sec1',{
    gradeReported:'6a',gradeSystemReported:'french',lengthReportedM:21}),
  row('cragguide:route2','route','Seconda via','cragguide:sec2',{
    gradeReported:'7b',gradeSystemReported:'french',lengthReportedM:27}),
  row('cragguide:route3','route','Terza via','cragguide:sec2',{gradeReported:'7b'}),
];
describe('curated climbing dossier',()=>{
  it('has provider-neutral canonical permalinks with real site hierarchy',()=>{
    const r=buildClimbingPermalinks(rows);
    expect(r.byRecord.get('cragguide:site1')?.path).toBe('/falesie/rocca-pendice/');
    expect(r.byRecord.get('cragguide:route1')?.path).toBe('/falesie/rocca-pendice/vie/prima-via/');
    expect(r.byRecord.get('cragguide:sec1')?.path).toBe('/falesie/rocca-pendice/settori/parete-est/');
    expect([...r.byPath].length).toBe(rows.length);
    expect(r.rows.every(x=>!x.path.includes('cragguide'))).toBe(true);
  });
  it('disambiguates duplicate leaf names deterministically',()=>{
    const data=[...rows,row('cragguide:route4','route','Prima via','cragguide:sec2')];
    const a=buildClimbingPermalinks(data);
    const b=buildClimbingPermalinks([...data].reverse());
    expect(a.byRecord.get('cragguide:route1')?.path).toBe(b.byRecord.get('cragguide:route1')?.path);
    expect(a.byRecord.get('cragguide:route1')?.path).not.toBe(a.byRecord.get('cragguide:route4')?.path);
    expect(climbingSlug('Via delle Àquile!')).toBe('via-delle-aquile');
  });
  it('grade filtering has sector-level consistency, no duplicate routes',()=>{
    const descendants=climbingChildren('cragguide:site1',rows);
    expect(descendants.filter(r=>r.kind==='route').length).toBe(3);
    expect(gradeDistribution(descendants.filter(r=>r.kind==='route'))).toEqual([
      {grade:'6a',count:1},{grade:'7b',count:2}
    ]);
    const filtered=descendants.filter(r=>r.kind==='route'&&r.gradeReported==='6a');
    const validSectors=descendants.filter(r=>r.kind==='sector'&&filtered.some(x=>x.parentId===r.id));
    expect(validSectors.map(r=>r.id)).toEqual(['cragguide:sec1']);
  });
  it('a shared parent locator never becomes a route or sector GPS coordinate',()=>{
    expect(independentlyMapped(rows[0])).toBe(true);
    expect(independentlyMapped(rows[1])).toBe(false);
    expect(independentlyMapped(rows[3])).toBe(false);
    expect(routeLengthSummary(rows.filter(r=>r.kind==='route'))).toEqual({
      average:24,measured:2,total:3
    });
  });
});
