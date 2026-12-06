import { describe, expect, it, vi } from 'vitest';
import { pilotCellKeys, searchTrailPilot } from './trailSearchPilot';
import { matchTrailSearchArea } from './trailAreaSearch';

const center={lng:12.986219,lat:43.316065};
const keys=pilotCellKeys(center);
const [a,b]=keys;
const fileNames=[a,b].map(k=>'cell-'+k.replace(':','_')+'-123456abcdef.json');
const row=(key:string,parts:number[][][])=>[key,'slug','Traccia','trail',parts];
const oldParts=[
  [[12.8,43.32],[12.9,43.32],[13,43.32],[13.2,43.32]],
  [[13.4,43.32],[13.5,43.32]],
] as const;
const source=(value:unknown)=>new Response(JSON.stringify(value));
function mock(cells:Record<string,string|null>,data:Record<string,unknown>) {
  return vi.fn(async (path:RequestInfo|URL)=>{
    const name=String(path).split('/').pop()!;
    return source(name==='manifest.json'?{version:1,dataset:'italy-legacy-pilot-not-complete',degrees:.125,cells}:data[name]);
  });
}
describe('compact trail pilot',()=>{
  it('joins candidate identities but never bridges geometry parts, and matches the whole line',async()=>{
    const fetcher=mock({...Object.fromEntries(keys.map(k=>[k,null])),[a]:fileNames[0],[b]:fileNames[1]},{
      [fileNames[0]]:[row('a',[[[12.9,43.32],[13,43.32]]]),row('gap',[[[12.7,43.32],[12.8,43.32]]])],
      [fileNames[1]]:[row('a',[[[13,43.32],[13.2,43.32]]]),row('gap',[[[13.2,43.32],[13.3,43.32]]])],
    });
    const data=await searchTrailPilot(center,new AbortController().signal,fetcher);
    expect(matchTrailSearchArea(center,{kind:'network',parts:oldParts})).toBe('network');
    expect(data.coverage).toBe('pilot-cells');
    expect(data.results.map(r=>r.key)).toEqual(['a']);
    expect(data.results[0].parts).toHaveLength(2);
    expect(fetcher).toHaveBeenCalledTimes(3);
  });
  it('distinguishes no pilot coverage from covered but empty index cells',async()=>{
    const absent=mock({},{}), empty=mock(Object.fromEntries(keys.map(k=>[k,null])),{});
    expect(await searchTrailPilot(center,new AbortController().signal,absent)).toEqual({coverage:'outside-pilot',results:[]});
    expect(await searchTrailPilot(center,new AbortController().signal,empty)).toEqual({coverage:'pilot-cells',results:[]});
    expect(absent).toHaveBeenCalledTimes(1);expect(empty).toHaveBeenCalledTimes(1);
  });
  it('does not load outside endpoints or unsafe filenames',async()=>{
    const fetcher=mock({[a]:'../routes-tiles/x.json'},{});
    expect(await searchTrailPilot({lng:0,lat:0},new AbortController().signal,fetcher)).toEqual({coverage:'outside-pilot',results:[]});
    expect(fetcher).not.toHaveBeenCalled();
    await expect(searchTrailPilot(center,new AbortController().signal,fetcher)).rejects.toThrow('Cella pilota non valida');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
