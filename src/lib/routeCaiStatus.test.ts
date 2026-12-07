import { describe, expect, it } from 'vitest';
import { routeCaiCatalogStatus } from './routeCaiStatus';

describe('stato di accatastamento dichiarato dal CAI', () => {
  it('distinguishes the five states from technical grades and today’s passability', () => {
    expect(routeCaiCatalogStatus(0)).toMatch(/Rilievo CAI e grado non indicati/);
    expect(routeCaiCatalogStatus(1)).toMatch(/Grado indicato, rilievo CAI non indicato/);
    expect(routeCaiCatalogStatus(2)).toMatch(/Rilievo CAI indicato, grado non indicato/);
    expect(routeCaiCatalogStatus(3)).toMatch(/In attesa di validazione/);
    expect(routeCaiCatalogStatus(4)).toMatch(/Validato nel catasto/);
    for(const n of [0,1,2,3,4])expect(routeCaiCatalogStatus(n)).not.toMatch(/aperto|percorribile/i);
  });
  it('does not convert technical classes or unverified strings into a CAI status', () => {
    for(const absent of ['4','CAI E','SDA 4','EE',undefined,null,5,3.2]) {
      expect(routeCaiCatalogStatus(absent)).toBeNull();
    }
  });
});
