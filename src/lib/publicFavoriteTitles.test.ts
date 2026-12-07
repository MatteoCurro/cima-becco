import { afterEach, expect, it, vi } from 'vitest';
import { loadPublicFavoriteTitles } from './publicFavoriteTitles';
afterEach(()=>vi.unstubAllGlobals());
it('resolves known public titles from compact indexes, never private user rows',async()=>{
  const fetcher=vi.fn(async(_url: string)=>({ok:true,json:async()=>[
    {slug:'osm-hiking-123',name:'Sentiero di prova'},
    {slug:'other-private-slug',name:'Da ignorare'},
    {slug:'osm-hiking-456',name:'  '},
  ]}));
  vi.stubGlobal('fetch',fetcher);
  const names=await loadPublicFavoriteTitles(['osm-hiking-123','other-private-slug','osm-hiking-456']);
  expect([...names]).toEqual([['osm-hiking-123','Sentiero di prova']]);
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(String(fetcher.mock.calls[0]?.[0]??'')).toContain('cai-new-trails-v1.json');
});
