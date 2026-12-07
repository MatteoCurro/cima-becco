import { expect, it } from 'vitest';
import { accountNavigation, accountContentHref, accountContentView, publicProfileHref } from './accountNavigation';
it('uses the same destinations across account and content workspace', () => {
  for (const hash of ['#account','#uploads','#account/stats/routes','#account/saved/places',accountContentHref.assignments,accountContentHref.contributions])
    expect(accountNavigation(hash).filter(link => link.current)).toHaveLength(1);
  expect(accountContentView(accountContentHref.assignments)).toBe('assignments');
  expect(accountContentView(accountContentHref.contributions)).toBe('contributions');
  expect(accountNavigation('#account',false).map(link=>link.id)).toEqual(['routes','stats','saved']);
  expect(publicProfileHref('test_climber')).toContain('#profilo/test_climber');
  expect(publicProfileHref('bad/handle')).toBeNull();
});
