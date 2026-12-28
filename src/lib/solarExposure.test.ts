import {describe,expect,it} from 'vitest';
import {sampleRoute} from './solarExposure';

describe('campionamento della luce lungo un percorso',()=>{
 it('usa posizioni ordinate e mantiene il numero di campioni limitato',()=>{
  const points=Array.from({length:101},(_,i)=>[12+i*.001,46.5]);
  const result=sampleRoute(points,20);
  expect(result.length).toBeGreaterThan(2);expect(result.length).toBeLessThanOrEqual(20);
  expect(result[0][0]).toBeGreaterThan(12);expect(result.at(-1)![0]).toBeLessThan(12.1);
  expect(result.every((p,i)=>i===0||p[0]>=result[i-1][0])).toBe(true);
 });
 it('non inventa coordinate per dati mancanti',()=>{expect(sampleRoute([])).toEqual([]);expect(sampleRoute([[NaN,0]])).toEqual([]);});
});
