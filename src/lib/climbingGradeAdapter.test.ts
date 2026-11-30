import {describe,it,expect} from 'vitest';
import {parseClimbingGrade,normalizeClimbingGradeScale,comparableClimbingGrade,
  compareClimbingGrades,displayClimbingGrade,climbingGradeOptions} from './climbingGradeAdapter';
import {gradeDistributionByScale,climbingGradeBucketKey} from './climbingDossierMetrics';
import type {CuratedClimbingRow} from './climbingCurated';

const grade=(name:string|null,scale:string|null='french')=>({grade:name,scale});
describe('M1-A: source-first climbing grade adaptation',()=>{
  it('resolves only explicit systems, never guesses from 6a',()=>{
    expect(normalizeClimbingGradeScale('FRANCESE')).toBe('french');
    expect(normalizeClimbingGradeScale('UIAA')).toBe('uiaa');
    expect(normalizeClimbingGradeScale('Fontainebleau')).toBe('font');
    expect(normalizeClimbingGradeScale('V-scale')).toBe('vscale');
    expect(normalizeClimbingGradeScale('UK')).toBe(null);
    expect(parseClimbingGrade(grade('6a',null)).status).toBe('ambiguous');
    expect(parseClimbingGrade(grade('')).status).toBe('missing');
    expect(parseClimbingGrade(grade(null)).status).toBe('missing');
  });
  it('reproduces Sandbag verified YDS conversion as an indicative interval',()=>{
    const source=grade('5.11a','yds');
    expect(parseClimbingGrade(source).status).toBe('valid');
    expect(displayClimbingGrade(source,'french')).toMatchObject({
      label:'6b+/6c',original:'5.11a',converted:true,indicative:true});
    expect(displayClimbingGrade(source,'ewbank').label).toBe('21');
    expect(displayClimbingGrade(source,'vscale').converted).toBe(false);
    expect(displayClimbingGrade(source,'vscale').label).toBe('5.11a');
  });
  it('sorts neighboring French grades by numeric score instead of text',()=>{
    const examples=['5c','6a','6a+','6b','7a'];
    const values=examples.map(item=>comparableClimbingGrade(grade(item)));
    expect(values.every(x=>typeof x==='number')).toBe(true);
    for(let i=1;i<values.length;i++)expect(values[i]!).toBeGreaterThan(values[i-1]!);
    expect(compareClimbingGrades(grade('6a'),grade('6b'))).toBeLessThan(0);
    expect(compareClimbingGrades(grade('6a'),grade('6A','font'))).toBe(null);
  });
  it('never mixes boulder and rope, even for the same characters',()=>{
    const input={grade:'6A',scale:'Fontainebleau',discipline:'boulder' as const};
    expect(parseClimbingGrade(input).status).toBe('valid');
    expect(displayClimbingGrade(input,'vscale').converted).toBe(true);
    expect(displayClimbingGrade(input,'french').converted).toBe(false);
    expect(parseClimbingGrade({...input,discipline:'rope'}).status).toBe('unsupported');
    expect(parseClimbingGrade(grade('V4','vscale')).status).toBe('valid');
  });
  it('fails closed on absent, reversed and unsupported labels',()=>{
    for(const input of [grade('0'),grade('n/a'),grade(''),grade('6z'),grade('6a?'),
      grade('7c/6a'),grade('6a/6b/7a'),grade('5.12',null),
      grade('VII','uiaa'),grade('5c','UK')]){
      expect(parseClimbingGrade(input).status).not.toBe('valid');
      expect(comparableClimbingGrade(input)).toBe(null);
      expect(displayClimbingGrade(input,'french').converted).toBe(false);
    }
    expect(parseClimbingGrade(grade('6a/6b')).status).toBe('valid');
    expect(climbingGradeOptions('french')).toContain('6b+');
    expect(climbingGradeOptions('uiaa')).toContain('7');
  });
  it('separates distributions for equal-looking source grades in different systems',()=>{
    const make=(id:string,gradeReported:string,gradeSystemReported?:string):CuratedClimbingRow=>({
      id,kind:'route',name:id,parentId:'cragguide:sector:1',sourceProvider:'cragguide',
      sourceUrl:'https://crag.guide/crags/1',sourceOnly:false,gradeReported,gradeSystemReported,
    });
    const data=[make('a','6a','french'),make('b','6a','Fontainebleau'),
      make('c','6a','french'),make('d','6a')];
    const bins=gradeDistributionByScale(data);
    expect(climbingGradeBucketKey('6a','french')).toBe(climbingGradeBucketKey('6a','Francese'));
    expect(climbingGradeBucketKey('6a','Fontainebleau')).not.toBe(climbingGradeBucketKey('6a','french'));
    expect(bins).toHaveLength(3);
    expect(bins.find(b=>b.scale==='french')?.count).toBe(2);
    expect(bins.find(b=>b.scale==='font')?.count).toBe(1);
    expect(bins.find(b=>b.scale===null)?.count).toBe(1);
    expect(data[0].gradeReported).toBe('6a');
  });
});
