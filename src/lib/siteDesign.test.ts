import { describe, expect, it, vi } from 'vitest';
import { DESIGN_STORAGE_KEY, resolveSiteDesign } from './siteDesign';

function storage(seed: Record<string,string> = {}) {
  const data = new Map(Object.entries(seed));
  return {
    getItem: vi.fn((key: string) => data.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => { data.set(key, value); }),
  };
}
const defaults = { search: '', v1Default: true, terraDefault: false };
describe('site design rollout', () => {
  it.each(['classic','terra','cimabecco-v1'])('ignores legacy preview preference %s', legacy => {
    const saved = storage({'cimabecco:design': legacy});
    expect(resolveSiteDesign({...defaults,storage:saved})).toBe('cimabecco-v1');
    expect(saved.setItem).not.toHaveBeenCalled();
  });
  it('keeps new explicit selection on a fresh page without query', () => {
    const saved = storage();
    expect(resolveSiteDesign({...defaults,storage:saved,search:'?design=classic'})).toBe('classic');
    expect(saved.setItem).toHaveBeenCalledWith(DESIGN_STORAGE_KEY,'classic');
    expect(resolveSiteDesign({...defaults,storage:saved})).toBe('classic');
    expect(resolveSiteDesign({...defaults,storage:saved,search:'?design=cimabecco-v1'})).toBe('cimabecco-v1');
    expect(resolveSiteDesign({...defaults,storage:saved})).toBe('cimabecco-v1');
  });
  it('respects explicit URL even if storage throws', () => {
    const denied = {
      getItem: () => { throw Error('denied'); },
      setItem: () => { throw Error('denied'); },
    };
    expect(resolveSiteDesign({...defaults,storage:denied,search:'?design=terra'})).toBe('terra');
    expect(resolveSiteDesign({...defaults,storage:denied})).toBe('cimabecco-v1');
    expect(resolveSiteDesign({...defaults,storage:undefined,search:'?design=classic'})).toBe('classic');
  });
  it('ignores invalid URL and stored values, preserves the rollback default', () => {
    const saved = storage({[DESIGN_STORAGE_KEY]:'invalid'});
    expect(resolveSiteDesign({...defaults,storage:saved,search:'?design=invalid'})).toBe('cimabecco-v1');
    expect(resolveSiteDesign({...defaults,storage:saved,v1Default:false})).toBe('classic');
    expect(resolveSiteDesign({...defaults,storage:saved,v1Default:false,terraDefault:true})).toBe('terra');
    expect(resolveSiteDesign({...defaults,storage:saved,terraDefault:true})).toBe('cimabecco-v1');
  });
});
