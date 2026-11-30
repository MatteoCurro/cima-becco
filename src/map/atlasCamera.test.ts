import {describe,expect,it} from 'vitest';
import {atlasCameraFrame,type AtlasCameraInputs} from './atlasCamera';

function inputs(overrides:Partial<AtlasCameraInputs>={}):AtlasCameraInputs{
  return {
    selected:null,selectedPoint:null,kind:'borgo',
    places:[],naturalPoints:[],naturalSourceLines:[],naturalPolygons:[],
    routes:[],fitNaturalSourceLines:false,fitNaturalPoints:false,
    maxFitNaturalZoom:14,initialPointZoom:13,...overrides,
  };
}
const a={lat:45.1,lng:11.2};
const b={lat:46.2,lng:12.3};
describe('Shared Atlas map framing — hover is not navigation',()=>{
  it('uses the SAME geographic camera key for freshly constructed selectedPoint objects',()=>{
    const first=atlasCameraFrame(inputs({selectedPoint:{...a}}));
    const rerender=atlasCameraFrame(inputs({selectedPoint:{...a}}));
    expect(first?.key).toBe(rerender?.key);
    expect(first?.type).toBe('point');
    expect(first).toMatchObject({center:[a.lng,a.lat],zoom:13});
  });
  it('keeps the camera for equivalent G1 sector/route points regardless of array identity or ordering',()=>{
    const first=atlasCameraFrame(inputs({
      selectedPoint:a,naturalPoints:[a,b],fitNaturalPoints:true,maxFitNaturalZoom:18,
    }));
    const hovered=atlasCameraFrame(inputs({
      selectedPoint:{...a},naturalPoints:[{...b},{...a}],
      fitNaturalPoints:true,maxFitNaturalZoom:18,
    }));
    expect(first?.key).toBe(hovered?.key);
    expect(first).toMatchObject({type:'bounds',padding:60,maxZoom:18});
  });
  it('allows a deliberate route/sector change to re-center, not a cursor hover',()=>{
    const site=atlasCameraFrame(inputs({selectedPoint:a}));
    const route=atlasCameraFrame(inputs({selectedPoint:b}));
    expect(site?.key).not.toBe(route?.key);
  });
  it('frames real trail geometries and does not change for freshly allocated equivalent routes',()=>{
    const routes=[{coordinates:[[11,45,100],[11.3,45.3,200]]}];
    const first=atlasCameraFrame(inputs({routes}));
    const rerender=atlasCameraFrame(inputs({
      routes:[{coordinates:[[11,45,100],[11.3,45.3,200]]}],
    }));
    expect(first?.key).toBe(rerender?.key);
    expect(first).toMatchObject({type:'bounds',bounds:[[11,45],[11.3,45.3]]});
  });
  it('frames the filtered ferrata positions, not the nationwide source-only overlay by default',()=>{
    const source=[{coordinates:[[6,37],[17,47]]}];
    const normal=atlasCameraFrame(inputs({naturalPoints:[a,b]}));
    const overlay=atlasCameraFrame(inputs({naturalPoints:[{...a},{...b}],
      naturalSourceLines:source,fitNaturalSourceLines:false}));
    expect(overlay?.key).toBe(normal?.key);
    const intentional=atlasCameraFrame(inputs({naturalPoints:[a,b],
      naturalSourceLines:source,fitNaturalSourceLines:true}));
    expect(intentional?.key).not.toBe(normal?.key);
  });
  it('changes the frame if a genuine search filter alters map extents',()=>{
    const both=atlasCameraFrame(inputs({naturalPoints:[a,b]}));
    const one=atlasCameraFrame(inputs({naturalPoints:[a]}));
    expect(one?.key).not.toBe(both?.key);
  });
  it('follows explicitly chosen lake polygons without responding to array identity',()=>{
    const polygons=[{slug:'lake-a',geometry:{coordinates:[[[[11,45],[12,45],[12,46],[11,45]]]]}},
      {slug:'lake-b',geometry:{coordinates:[[[[13,47],[14,47],[14,48],[13,47]]]]}}];
    const lake=atlasCameraFrame(inputs({naturalPolygons:polygons,selectedPolygonSlug:'lake-a'}));
    const same=atlasCameraFrame(inputs({naturalPolygons:structuredClone(polygons),
      selectedPolygonSlug:'lake-a'}));
    const other=atlasCameraFrame(inputs({naturalPolygons:polygons,selectedPolygonSlug:'lake-b'}));
    expect(lake?.key).toBe(same?.key);
    expect(lake?.key).not.toBe(other?.key);
  });
  it('ignores malformed coordinates rather than passing invalid bounds to MapLibre',()=>{
    expect(atlasCameraFrame(inputs({naturalPoints:[{lat:NaN,lng:11}]}))).toBeNull();
  });
});
