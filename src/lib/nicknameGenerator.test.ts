import { describe, expect, it } from 'vitest';
import { BATTLE_NAME_VARIANTS, generateBattleName, isLegacyProvisionalHandle } from './nicknameGenerator';
import { usernameProblem } from './username';

describe('nomi da battaglia del Becco v2', () => {
  it('genera migliaia di combinazioni valide senza codici finali', () => {
    expect(BATTLE_NAME_VARIANTS).toBeGreaterThan(4300);
    let seed = 0x12ab34cd;
    const random = (max: number) => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed % max;
    };
    const seen = new Set<string>();
    for (let i = 0; i < 2000; i++) {
      const name = generateBattleName('', random);
      expect(usernameProblem(name)).toBeNull();
      expect(name).toMatch(/^[a-z0-9-]{3,24}$/);
      expect(name).not.toMatch(/-[0-9a-f]{4,}$/);
      seen.add(name);
    }
    expect(seen.size).toBeGreaterThan(500);
  });
  it('non ripropone il nome attuale nemmeno se il RNG non cambia', () => {
    const first = generateBattleName('', () => 0);
    const second = generateBattleName(first, () => 0);
    expect(second).not.toBe(first);
    expect(usernameProblem(second)).toBeNull();
  });
  it('mantiene il riconoscimento dei nickname provvisori legacy', () => {
    expect(isLegacyProvisionalHandle('becco_0123456789abcdef12')).toBe(true);
    expect(isLegacyProvisionalHandle('becco_forte')).toBe(false);
    expect(isLegacyProvisionalHandle('pippa-sul-crux')).toBe(false);
  });
});
