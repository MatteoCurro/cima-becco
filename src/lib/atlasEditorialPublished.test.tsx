import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,render,screen,act} from '@testing-library/react';
import {editorialSeedTag} from './atlasEditorialSeed.mjs';
import {useAtlasEditorialPublished} from './atlasEditorialPublished';

function Intro(){
 const {data}=useAtlasEditorialPublished('gym');
 return <p>{data?.description??'Testo precedente'}</p>;
}
afterEach(()=>{
 cleanup();
 document.getElementById('cb-atlas-editorial-seed')?.remove();
 window.history.replaceState(null,'','/');
 vi.unstubAllGlobals();
});

it('renders public data on initial mount without waiting for the shard and never reuses a seed for another pathname',async()=>{
 const path='/palestre/king-rock-verona/';
 const description='Descrizione CMS già pubblicata';
 window.history.replaceState(null,'',path);
 document.head.insertAdjacentHTML('beforeend',editorialSeedTag(path,{description}));
 let complete!:(r:Response)=>void;
 vi.stubGlobal('fetch',vi.fn(()=>new Promise<Response>(resolve=>{complete=resolve;})));
 const view=render(<Intro/>);
 expect(screen.getByText(description)).toBeDefined();
 expect(screen.queryByText('Testo precedente')).toBeNull();
 await act(async()=>complete(new Response(JSON.stringify({schema:'cimabecco.editorial-public.v2',rows:{[path]:{description}}}))));
 expect(screen.getByText(description)).toBeDefined();
 window.history.replaceState(null,'','/palestre/other-gym/');
 view.rerender(<Intro/>);
 expect(screen.getByText('Testo precedente')).toBeDefined();
 expect(screen.queryByText(description)).toBeNull();
 window.history.replaceState(null,'',path);
 document.getElementById('cb-atlas-editorial-seed')?.remove();
 view.rerender(<Intro/>);
 expect(screen.getByText(description)).toBeDefined();
});
