import { describe, it, expect } from 'vitest';
import { initialAtlasPitch } from './initialAtlasPitch';

describe('V1 home 3D camera reveal', () => {
  it('starts partly pitched, then the real terrain camera eases to its requested pose', () => {
    expect(initialAtlasPitch(61,'home',true,false)).toBe(42);
  });
  it('does not tilt the camera on behalf of reduced-motion users', () => {
    expect(initialAtlasPitch(61,'home',true,true)).toBe(61);
  });
  it('never applies an entrance animation to classic or dossier maps', () => {
    expect(initialAtlasPitch(57,'home',false,false)).toBe(57);
    expect(initialAtlasPitch(48,'detail',true,false)).toBe(48);
    expect(initialAtlasPitch(0,'index',true,false)).toBe(0);
    expect(initialAtlasPitch(0,'home',true,false)).toBe(0);
  });
});
