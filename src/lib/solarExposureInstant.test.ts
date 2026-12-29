import {describe,expect,it,vi} from 'vitest';
import {solarPosition} from '../map/solarPosition';
import {routeExposureAtTime} from './solarExposure';

vi.mock('../map/solarPosition',()=>({solarPosition:vi.fn(()=>({altitude:20,azimuth:0}))}));
describe('luce alla stessa ora su tutta la traccia',()=>{
 it('valuta ogni punto nello stesso istante e rispetta il suo orizzonte',()=>{
  const instant=new Date('2026-06-21T10:00:00Z');
  const states=routeExposureAtTime([[12,46],[12.1,46.1]],[Array(72).fill(0),Array(72).fill(30)],instant);
  expect(states).toEqual(['sole','ombra']);
  expect(vi.mocked(solarPosition).mock.calls.map(call=>call[0])).toEqual([instant,instant]);
 });
});
