import { describe, expect, it } from 'vitest';
import { generateBattleName, isLegacyProvisionalHandle } from './nicknameGenerator';
import { usernameProblem } from './username';

describe('generatore dei nomi da battaglia', () => {
  it('produce migliaia di nomi conformi a lunghezza, alfabeto e grammatica', () => {
    let seed = 0x12ab34cd;
    const rng = (max: number) => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed % max;
    };
    const seen = new Set<string>();
    for (let i = 0; i < 1500; i++) {
      const name = generateBattleName('', rng);
      expect(usernameProblem(name)).toBeNull();
      expect(name.length).toBeLessThanOrEqual(24);
      expect(name).toMatch(/^[a-z0-9-]+$/);
      expect(name).toContain('-');
      seen.add(name);
    }
    expect(seen.size).toBeGreaterThan(100);
  });

  it('non ripropone il nome corrente e non include email o dati personali', () => {
    const random = () => 0;
    const first = generateBattleName('', random);
    const second = generateBattleName(first, random);
    expect(second).not.toBe(first);
    expect(second).not.toContain('@');
    expect(usernameProblem(second)).toBeNull();
  });

  it('identifica soltanto il vecchio handle provvisorio generato dal trigger', () => {
    expect(isLegacyProvisionalHandle('becco_0123456789abcdef12')).toBe(true);
    expect(isLegacyProvisionalHandle('becco_0123456789ab')).toBe(true);
    expect(isLegacyProvisionalHandle('becco_forte')).toBe(false);
    expect(isLegacyProvisionalHandle('stambecco-in-ferie')).toBe(false);
  });
});
