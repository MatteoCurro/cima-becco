import {describe,it,expect} from 'vitest';
import {beginHomeWeatherRefresh,parseHomeMapWeather} from './homeMapWeather';
const parse=(code:number,options:Record<string,unknown>={})=>parseHomeMapWeather({current:{
  temperature_2m:-3,weather_code:code,...options,
}});
describe('Meteo attuale al centro della mappa',()=>{
  it('keeps a reading only when refreshing its own centre',()=>{
    const reading={key:'46.55:12.10',data:parse(80)};
    expect(beginHomeWeatherRefresh(reading,reading.key)).toBe(reading);
    expect(beginHomeWeatherRefresh(reading,'46.55:12.15')).toEqual({key:'46.55:12.15',data:null});
    expect(beginHomeWeatherRefresh({key:reading.key,data:null,error:true},reading.key)).toEqual({key:reading.key,data:null});
  });
  it('distinguishes snow, rain showers, fog and thunderstorms by explicit WMO code',()=>{
    for(const id of [71,73,75,77,85,86]) expect(parse(id)?.mode).toBe('snow');
    for(const id of [80,81,82,95,96,99]) expect(parse(id)?.mode).toBe('rain');
    for(const id of [45,48]) expect(parse(id)?.mode).toBe('fog');
    expect(parse(92)?.mode).toBe('clear');
    expect(parse(92)?.label).toBe('Condizioni non disponibili');
    expect(parse(3,{relative_humidity_2m:100,cloud_cover:100})?.mode).toBe('clear');
  });
  it('never promotes stale or malformed input to a valid observation',()=>{
    expect(parseHomeMapWeather(null)).toBeNull();
    expect(parseHomeMapWeather({current:{temperature_2m:null}})).toBeNull();
    expect(parse(0,{time:'2030-01-01T90:90',is_day:null})).toMatchObject({light:'neutral',localTime:null});
  });
  it('uses the local observation clock and sunrise and sunset for that same date',()=>{
    const daily={sunrise:['2030-01-01T07:42'],sunset:['2030-01-01T16:38']};
    const at=(time:string)=>parseHomeMapWeather({daily,current:{temperature_2m:0,weather_code:0,time}});
    expect(at('2030-01-01T07:33')).toMatchObject({light:'dawn',localTime:'07:33'});
    expect(at('2030-01-01T12:10')?.light).toBe('day');
    expect(at('2030-01-01T16:47')?.light).toBe('dusk');
    expect(at('2030-01-01T23:15')?.light).toBe('night');
    expect(at('2030-01-02T23:15')?.light).toBe('neutral');
    expect(at('2030-01-01T07:07')?.lightMix).toEqual({night:1,dawn:0,dusk:0});
    expect(at('2030-01-01T07:33')?.lightMix?.dawn).toBeGreaterThan(.6);
    expect(at('2030-01-01T07:42')?.lightMix).toEqual({night:0,dawn:1,dusk:0});
    expect(at('2030-01-01T07:59')?.lightMix?.dawn).toBeLessThan(.65);
    expect(at('2030-01-01T12:10')?.lightMix).toEqual({night:0,dawn:0,dusk:0});
    expect(at('2030-01-01T16:38')?.lightMix).toEqual({night:0,dawn:0,dusk:1});
  });
});
