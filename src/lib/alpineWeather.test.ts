import { describe, expect, it } from 'vitest';
import { seasonalMeans, weatherLabel } from './alpineWeather';

describe('meteo alpino sicuro e contestualizzato',()=>{
  it('calcola le stagioni su dati effettivi, non inventa valori mancanti',()=>{
    const r=seasonalMeans(
      ['2021-01-01','2021-02-16','2021-04-10','2021-07-22','2021-12-30','non-data'],
      [-2,0,8,20,4,30],
    );
    expect(r.period).toBe('2021–2025');
    expect(r.seasons[0].averageC).toBe(0.7);
    expect(r.seasons[0].days).toBe(3);
    expect(r.seasons[1].averageC).toBe(8);
    expect(r.seasons[2].averageC).toBe(20);
    expect(r.seasons[3].days).toBe(0);
    expect(Number.isNaN(r.seasons[3].averageC)).toBe(true);
  });
  it('gli errori di codice meteo non diventano falsi bollettini',()=>{
    expect(weatherLabel(71)).toBe('Neve');
    expect(weatherLabel(95)).toBe('Temporali');
    expect(weatherLabel(900)).toBe('Variabile');
  });
});
