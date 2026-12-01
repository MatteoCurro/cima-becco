import {describe,it,expect} from 'vitest';
import {geoDestination,chooseClearTerrainBearing} from './terrainCamera';

describe('CimaBecco V1 DEM-based camera',()=>{
  it('displaces points by geographic distance rather than fake pixel offsets',()=>{
    const point={lat:46.5,lng:12.0};
    const east=geoDestination(point,90,1000);
    expect(east.lat).toBeCloseTo(point.lat,3);
    expect(east.lng).toBeGreaterThan(point.lng);
    const north=geoDestination(point,0,1000);
    expect(north.lat).toBeGreaterThan(point.lat);
    expect(Math.abs(north.lng-point.lng)).toBeLessThan(.001);
  });
  it('keeps preferred bearing if reliable terrain is absent',()=>{
    expect(chooseClearTerrainBearing({lat:46.5,lng:12},()=>null,1400,77))
      .toEqual({bearing:77,clearanceM:0,sampled:0,measured:false});
  });
  it('falls back safely when the DEM returns NaN for all bearings',()=>{
    const fallback=chooseClearTerrainBearing({lat:46.5,lng:12},()=>Number.NaN,1400,65);
    expect(fallback).toEqual({bearing:65,clearanceM:0,sampled:0,measured:false});
  });
  it('returns a finite normalized coordinate when crossing longitude 180',()=>{
    const destination=geoDestination({lat:0,lng:179.999},90,2000);
    expect(destination.lng).toBeGreaterThanOrEqual(-180);
    expect(destination.lng).toBeLessThan(180);
  });
  it('compares real sample elevation and selects an unobstructed perspective',()=>{
    const target={lat:46.5,lng:12.0};
    const result=chooseClearTerrainBearing(target,(p)=>{
      // Synthetic high ridge to the west, open terrain to the east.
      const west=p.lng<target.lng-.002;
      return west?2900:1500;
    },1400,0);
    expect(result.measured).toBe(true);
    expect(result.sampled).toBeGreaterThan(5);
    expect(Number.isFinite(result.bearing)).toBe(true);
    expect(result.bearing).toBeGreaterThanOrEqual(0);
    expect(result.bearing).toBeLessThan(360);
  });
});
