import {describe,expect,it} from 'vitest';
import {encodeTopoPath,decodeTopoPath} from './climbingTopoPath';
describe('climbing photo path authoring format',()=>{
  it('roundtrips normalized paths, marker codes and dotted lines',()=>{
    const src='0.682,0.823:|0.642,0.453B|0.557,0.177A';
    const points=decodeTopoPath(src);
    expect(points).toHaveLength(3);
    expect(points[0].dottedNext).toBe(true);
    expect(points[1].marker).toBe('B');
    expect(points[2].marker).toBe('A');
    expect(encodeTopoPath(points)).toBe(src);
  });
  it('rejects coordinates beyond the image and degenerate routes',()=>{
    expect(decodeTopoPath('2,0.3|0.2,0.4')).toEqual([]);
    expect(()=>encodeTopoPath([{x:0.2,y:0.2,marker:null,dottedNext:false},
      {x:0.2,y:0.2,marker:null,dottedNext:false}])).toThrow();
    expect(()=>encodeTopoPath([{x:0.2,y:0.3,marker:null,dottedNext:false},
      {x:1.2,y:0.2,marker:null,dottedNext:false}])).toThrow();
  });
});
