import {describe,it,expect} from 'vitest';
import {findPotentialClimbingDuplicates,normalizeClimbingIdentityName,
  type ClimbingDuplicateSubject} from './climbingDuplicateCheck';

const index:ClimbingDuplicateSubject[]=[
  {id:'cragguide:site:1',kind:'site',name:'Rocca Pèndice',parentId:null,
    point:{lat:45.300, lng:11.800},href:'/falesie/rocca-pendice/'},
  {id:'community:site:2',kind:'site',name:'Rocca Pendice Alta',parentId:null,
    point:{lat:45.301,lng:11.802}},
  {id:'cragguide:site:3',kind:'site',name:'Rocca Pendice',parentId:null,
    point:{lat:46.300,lng:12.800}},
  {id:'cragguide:route:a',kind:'route',name:'Via del Sole',parentId:'cragguide:sector:x'},
  {id:'cragguide:route:b',kind:'route',name:'Via del Sole',parentId:'cragguide:sector:y'},
];
describe('M2 climbing duplicate screening',()=>{
  it('normalizes accents and punctuation without changing source data',()=>{
    expect(normalizeClimbingIdentityName('  Rócca–Pèndice! ')).toBe('rocca pendice');
    expect(index[0].name).toBe('Rocca Pèndice');
  });
  it('flags a nearby homonym as candidate and does not fuse identities',()=>{
    const matches=findPotentialClimbingDuplicates({kind:'site',name:'Rocca Pendice',
      point:{lat:45.3002,lng:11.8002}},index);
    expect(matches[0].classification).toBe('candidate');
    expect(matches.some(m=>m.subject.id==='cragguide:site:3')).toBe(false);
  });
  it('never labels a proximity-only match as certain',()=>{
    const matches=findPotentialClimbingDuplicates({kind:'site',name:'Rocca',
      point:{lat:45.300,lng:11.800}},index);
    expect(matches[0].classification).toBe('candidate');
    expect(matches[0].reason).toBe('same-location');
  });
  it('treats a documented stable ID or crosswalk as certain',()=>{
    const withSource=[{...index[0],sourceIds:['osm:way:345']}];
    const matches=findPotentialClimbingDuplicates({kind:'site',name:'Rocca Nuova',
      id:'cragguide:site:1',sourceIds:['osm:way:345']},withSource);
    expect(matches).toHaveLength(1);
    expect(matches[0].classification).toBe('certain');
  });
  it('checks sibling routes but never merges same-named routes in another sector',()=>{
    const matches=findPotentialClimbingDuplicates({kind:'route',name:'Via del Sole',
      parentId:'cragguide:sector:x'},index);
    expect(matches.map(m=>m.subject.id)).toEqual(['cragguide:route:a']);
  });
  it('gracefully skips unknown names, missing coordinates and wrong kinds',()=>{
    expect(findPotentialClimbingDuplicates({kind:'site',name:' '},index)).toEqual([]);
    expect(findPotentialClimbingDuplicates({kind:'sector',name:'Rocca Pendice'},index)).toEqual([]);
    expect(findPotentialClimbingDuplicates({kind:'site',name:'Rocca Pendice'},index)
      .every(m=>m.classification==='candidate')).toBe(true);
  });
});
