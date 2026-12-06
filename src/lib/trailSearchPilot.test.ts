import { describe, expect, it, vi } from 'vitest';
import { pilotCellKeys, pilotResultHref, searchTrailPilot, trailStageHref } from './trailSearchPilot';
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
function mock(cells:Record<string,string|null>,data:Record<string,unknown>,starts?:unknown[]) {
  return vi.fn(async (path:RequestInfo|URL)=>{
    const name=String(path).split('/').pop()!;
    return source(name==='manifest.json'?{version:1,dataset:'italy-legacy-pilot-not-complete',degrees:.125,cells,starts}:data[name]);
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
    expect(await searchTrailPilot(center,new AbortController().signal,absent)).toEqual({coverage:'outside-pilot',results:[],starts:[]});
    expect(await searchTrailPilot(center,new AbortController().signal,empty)).toEqual({coverage:'pilot-cells',results:[],starts:[]});
    expect(absent).toHaveBeenCalledTimes(1);expect(empty).toHaveBeenCalledTimes(1);
  });
  it('does not load outside endpoints or unsafe filenames',async()=>{
    const fetcher=mock({[a]:'../routes-tiles/x.json'},{});
    expect(await searchTrailPilot({lng:0,lat:0},new AbortController().signal,fetcher)).toEqual({coverage:'outside-pilot',results:[],starts:[]});
    expect(fetcher).not.toHaveBeenCalled();
    await expect(searchTrailPilot(center,new AbortController().signal,fetcher)).rejects.toThrow('Cella pilota non valida');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});

it('shrinks both cell selection and membership when the visible circle covers fewer metres',async()=>{
  const one=pilotCellKeys(center,800);
  expect(one.length).toBeLessThan(keys.length);
  const [key]=one;
  const name='cell-'+key.replace(':','_')+'-123456abcdef.json';
  const fetcher=mock({...Object.fromEntries(keys.map(k=>[k,null])),[key]:name},{
    [name]:[row('near',[[[12.98,43.316],[12.988,43.316]]]),row('far',[[[12.99,43.331],[13.001,43.331]]])],
  });
  const signal=new AbortController().signal;
  expect((await searchTrailPilot(center,signal,fetcher,2500)).results.map(r=>r.key)).toEqual(['near','far']);
  expect((await searchTrailPilot(center,signal,fetcher,800)).results.map(r=>r.key)).toEqual(['near']);
  const before=fetcher.mock.calls.length;
  expect((await searchTrailPilot(center,signal,fetcher,6500)).coverage).toBe('zoom-in');
  expect(fetcher.mock.calls).toHaveLength(before);
});

it('keeps documented stages separate from network coverage and obeys the current radius', async()=>{
  const stage={slug:'tappa-si-b04',label:'Rifugio Lagazuoi',code:'SI B04',
    source:'https://sentieroitalia.cai.it/track/si-b04/',lng:12.008133,lat:46.527734};
  const fetcher=mock({}, {}, [stage]);
  const fix={lng:12.035,lat:46.527734}, signal=new AbortController().signal;
  const found=await searchTrailPilot(fix,signal,fetcher,2940);
  expect(found).toEqual({coverage:'outside-pilot',results:[],starts:[stage]});
  expect(trailStageHref(found.starts[0])).toBe('/trekking/sentiero-italia/tappa-si-b04/');
  expect((await searchTrailPilot(fix,signal,fetcher,1470)).starts).toEqual([]);
  expect(fetcher).toHaveBeenCalledTimes(2);
  await expect(searchTrailPilot(fix,signal,mock({}, {}, [{...stage,source:'https://example.com/'}])))
    .rejects.toThrow('Partenze pilota non valide');
});

it('matches a published GPX as a ferrata alignment, never as a documented start',async()=>{
  const colodri={lng:10.8913925,lat:45.9272553}, signal=new AbortController().signal;
  const [key]=pilotCellKeys(colodri,200);
  const name='cell-'+key.replace(':','_')+'-123456abcdef.json';
  const geometry=[[[10.8913925,45.9272553],[10.8913445,45.927265]]];
  const entry=['cb-ferrata-0014','colodri-colt','Via ferrata dei Colodri','ferrata',geometry,'provincial_named_ferrata_alignment'];
  const hit=await searchTrailPilot(colodri,signal,mock({[key]:name},{[name]:[entry]}),200);
  expect(hit.results[0].role).toBe('provincial_named_ferrata_alignment');
  expect(pilotResultHref(hit.results[0])).toBe('/ferrate/colodri-colt/');
  expect(hit.starts).toEqual([]);
  await expect(searchTrailPilot(colodri,signal,mock({[key]:name},{[name]:[[...entry.slice(0,5),'unknown']]}),200))
    .rejects.toThrow('Geometrie pilota non valide');
});
