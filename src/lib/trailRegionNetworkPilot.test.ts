import { describe,expect,it,vi } from 'vitest';
import { abruzzoPilotCells,searchAbruzzoNetwork } from './trailRegionNetworkPilot';
const center={lng:13.5625,lat:42.4375,radiusM:1000};
const key='108:339';
const file='network-108_339-abcdef123456.json';
const manifest=(scope:string,file:string|null)=>({version:1,dataset:'osm-region-network-g0',regionCode:13,degrees:.125,
  quality:'G0',isPublished:false,startAccessVerified:false,licence:'ODbL-1.0',cells:{[key]:{scope,file}}});
const fake=(m:unknown,rows:unknown=[])=>vi.fn(async (url:string)=>new Response(JSON.stringify(url.endsWith('manifest.json')?m:rows)));
const signal=new AbortController().signal;
describe('Abruzzo dev network adapter',()=>{
  it('only loads intersecting cells and does not invent a slug, access or break bridge',async()=>{
    expect(abruzzoPilotCells(center)).toEqual([key]);
    const line=[[13.56,42.435],[13.565,42.44]];
    const gap=[[[13.3,42.43],[13.31,42.43]],[[13.8,42.43],[13.81,42.43]]];
    const fetcher=fake(manifest('interior',file),[[123,[1,7],[line,line]],[456,[7],gap]]);
    const result=await searchAbruzzoNetwork(center,signal,fetcher as typeof fetch);
    expect(result.coverage).toBe('complete');
    expect(result.results).toEqual([{discipline:'trail',key:'abruzzo-g0-123',networkSource:'abruzzo-g0',parts:[line],slug:'',title:'Tratto escursionistico 1'}]);
    expect(fetcher.mock.calls.map(([url])=>url.split('/').at(-1))).toEqual(['manifest.json',file]);
  });
  it('distinguishes known empty, border and out-of-scope',async()=>{
    const empty=fake(manifest('interior',null));
    await expect(searchAbruzzoNetwork(center,signal,empty as typeof fetch)).resolves.toEqual({coverage:'complete',results:[]});
    expect(empty).toHaveBeenCalledTimes(1);
    const boundary=fake(manifest('boundary',null));
    await expect(searchAbruzzoNetwork(center,signal,boundary as typeof fetch)).resolves.toEqual({coverage:'partial',results:[]});
    const outside=fake(undefined);
    for(const c of [{lng:12.49,lat:41.89,radiusM:1000},{...center,radiusM:6000}]){
      await expect(searchAbruzzoNetwork(c,signal,outside as typeof fetch)).resolves.toEqual({coverage:'outside',results:[]});
    }
    expect(outside).not.toHaveBeenCalled();
  });
  it('rejects unexpected file paths and aborts outdated searches',async()=>{
    const bad=fake(manifest('interior','../escape.json'));
    await expect(searchAbruzzoNetwork(center,signal,bad as typeof fetch)).rejects.toThrow('Cella Abruzzo non valida');
    expect(bad).toHaveBeenCalledTimes(1);
    const aborted=new AbortController();aborted.abort();
    await expect(searchAbruzzoNetwork(center,aborted.signal,fake(manifest('interior',null)) as typeof fetch)).rejects.toMatchObject({name:'AbortError'});
  });
});
