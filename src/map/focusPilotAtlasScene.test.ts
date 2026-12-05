import {describe,expect,it,vi} from 'vitest';
import {resolveFocusPilotAtlasScene} from './focusPilotAtlasScene';
import type {Route} from '../types';

const scene=(entities:unknown[])=>({id:'territory-v2-02fa4200a5239042',title:'Prova Focus',entities});
const points=[
  {id:'town-a',kind:'town',name:'Paese',href:'/borghi/paese-verificato/',point:[11,46]},
  {id:'refuge-a',kind:'refuge',name:'Rifugio',href:'/rifugi/rifugio-verificato/',point:[11.01,46.01]},
  {id:'summit-a',kind:'summit',name:'Cima',href:'/cime/cima-verificata/',point:[11.02,46.02]},
];
const trail={slug:'sentiero-di-prova',coordinates:[[11,46,0],[11.03,46.03,3]]} as Route;
const routeItem=async()=>{
  const digest=await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(trail.coordinates)));
  return {id:'route:'+trail.slug,kind:'route',name:'Sentiero di prova',href:'/route/'+trail.slug+'/',
    point:[11,46],geometryRef:{kind:'published_route_coordinates',slug:trail.slug},geometryVertices:2,
    geometrySha256:Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('')};
};

describe('reviewed Focus scene → shared Atlas',()=>{
  it('passes authoritative points and URLs without starting any track requests',async()=>{
    const load=vi.fn();
    const r=await resolveFocusPilotAtlasScene(scene(points),load);
    expect(r?.points).toHaveLength(3);
    expect(r?.pointLinks.get('town-a')).toBe('/borghi/paese-verificato/');
    expect(r?.request.routeSlugs).toEqual([]);
    expect(load).not.toHaveBeenCalled();
  });
  it('preserves the full track instead of displaying a pin in its place',async()=>{
    const r=await resolveFocusPilotAtlasScene(scene([...points,await routeItem()]),async()=>trail);
    expect(r?.points).toHaveLength(3);
    expect(r?.routes).toEqual([trail]);
    expect(r?.routeLinks.get(trail.slug)).toBe('/route/sentiero-di-prova/');
  });
  it('rejects a failing loader, a missing track, or changed coordinates with the same vertex count',async()=>{
    const s=scene([...points,await routeItem()]);
    expect(await resolveFocusPilotAtlasScene(s,async()=>{throw Error('offline');})).toBeNull();
    expect(await resolveFocusPilotAtlasScene(s,async()=>null)).toBeNull();
    expect(await resolveFocusPilotAtlasScene(s,async()=>({...trail,coordinates:[[11.001,46,0],[11.03,46.03,3]]}))).toBeNull();
  });
  it('accepts a changed elevation only with the verified map fingerprint',async()=>{
    const entry=await routeItem();
    const update:Route={...trail,coordinates:[[11,46,850],[11.03,46.03,853]]};
    const bytes=await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([[11,46],[11.03,46.03]])));
    const mapGeometrySha256=Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
    expect(await resolveFocusPilotAtlasScene(scene([...points,entry]),async()=>update)).toBeNull();
    const ready=scene([...points,{...entry,mapGeometrySha256}]);
    expect((await resolveFocusPilotAtlasScene(ready,async()=>update))?.routes).toEqual([update]);
    expect(await resolveFocusPilotAtlasScene(ready,async()=>({...trail,coordinates:[[11,46,850],[11.04,46.03,853]]}))).toBeNull();
  });
  it('holds unsupported geometry and paths not matching the canonical category',async()=>{
    const loader=vi.fn();
    expect(await resolveFocusPilotAtlasScene(scene([{...points[0],href:'/route/not-a-town/'},...points.slice(1)]),loader)).toBeNull();
    expect(await resolveFocusPilotAtlasScene(scene([{...points[0],geometryVertices:12},...points.slice(1)]),loader)).toBeNull();
    expect(await resolveFocusPilotAtlasScene(scene([points[0],...points]),loader)).toBeNull();
    expect(loader).not.toHaveBeenCalled();
  });
});

