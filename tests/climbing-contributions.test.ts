import {describe,expect,it} from 'vitest';
import {CLIMBING_FIELDS,prepareClimbingPatch} from '../src/lib/climbingContributions';

describe('versioned crag contributions',()=>{
 it('exposes only supported fact keys; never publishes source facts from anonymous edits',()=>{
  const keys=CLIMBING_FIELDS.map(f=>f.key);
  expect(new Set(keys).size).toBe(keys.length);
  expect(keys).toEqual(expect.arrayContaining([
   'gradeReported','rockTypeReported','boltsCountReported','pitchesReported',
   'orientation','routeDescription','routeHeightM','approachNotes','boltingTypeReported',
  ]));
  expect(keys).not.toContain('is_public');
  expect(keys).not.toContain('review_status');
 });
 it('keeps absent values absent and a true zero separate from null',()=>{
  expect(prepareClimbingPatch({
   gradeReported:' 6b+ ',boltsCountReported:'0',lengthReportedM:'',
   rockTypeReported:'calcare'
  })).toEqual({gradeReported:'6b+',boltsCountReported:0,rockTypeReported:'calcare'});
 });
 it('keeps latitude/longitude decimal values without inventing route attack points',()=>{
  expect(prepareClimbingPatch({latitude:'46,51002',longitude:'12.25013',name:'Monte'}))
   .toEqual({latitude:46.51002,longitude:12.25013,name:'Monte'});
  expect(()=>prepareClimbingPatch({longitude:'12deg'})).toThrow('Valore numerico');
 });
});
