import {describe,expect,it} from 'vitest';
import {computeShadow} from './solarShadow.worker';
import {solarPosition} from './solarPosition';

describe('sole e ombra',()=>{
  it('posiziona il sole sopra l’orizzonte a mezzogiorno e sotto di notte',()=>{
    expect(solarPosition(new Date('2026-06-21T11:00:00Z'),46.5,12.1).altitude).toBeGreaterThan(60);
    expect(solarPosition(new Date('2026-06-21T23:00:00Z'),46.5,12.1).altitude).toBeLessThan(0);
  });
  it('proietta l’ombra di una cresta nella direzione opposta al sole',()=>{
    const width=15,height=15,grid=new Float32Array(width*height);
    for(let y=0;y<height;y++)grid[y*width+6]=500;
    const common={grid,width,height,outWidth:1,outHeight:1,offsetX:3,offsetY:7,metres:100,altitude:10};
    expect(computeShadow({...common,azimuth:90})[3]).toBeGreaterThan(100);
    expect(computeShadow({...common,azimuth:270})[3]).toBe(0);
    expect(computeShadow({...common,azimuth:270,altitude:-1})[3]).toBeGreaterThan(100);
  });
});
