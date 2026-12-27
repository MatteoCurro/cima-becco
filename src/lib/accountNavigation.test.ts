import { expect, it } from 'vitest';
import { accountNavigation, personalProfileNavigation, accountContentHref, accountContentView, publicProfileHref } from './accountNavigation';
it('uses the same destinations across account and content workspace', () => {
  for (const hash of ['#account','#uploads','#account/stats/routes','#account/saved/places',accountContentHref.assignments,accountContentHref.contributions])
    expect(accountNavigation(hash).filter(link => link.current)).toHaveLength(1);
  expect(accountContentView(accountContentHref.assignments)).toBe('assignments');
  expect(accountContentView(accountContentHref.contributions)).toBe('contributions');
  expect(accountContentView(accountContentHref.tracks)).toBe('tracks');
  expect(accountContentView(accountContentHref.social+'?persona=test')).toBe('social');
  expect(accountNavigation('#account',false).map(link=>link.id)).toEqual(['routes','stats','saved']);
  expect(publicProfileHref('test_climber')).toContain('#profilo/test_climber');
  expect(publicProfileHref('bad/handle')).toBeNull();
});

it('keeps only three profile destinations and maps historical subroutes to their parent',()=>{
  for(const hash of ['#account','#uploads','#account/stats/routes','#account/saved/places',accountContentHref.contributions,accountContentHref.assignments]){
    const links=personalProfileNavigation(hash);
    expect(links.map(link=>link.label)).toEqual(['Attività','Salvati','Contributi','Amici e messaggi','Tracce GPX']);
    expect(links.filter(link=>link.current)).toHaveLength(1);
  }
});
