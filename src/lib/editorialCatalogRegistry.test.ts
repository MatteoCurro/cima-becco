import {expect,it} from 'vitest';
import {editorialCatalogCategory,catalogName} from './editorialCatalogRegistry.mjs';
it('indexes only real canonical detail path patterns, not menus or arbitrary URLs',()=>{
  expect(editorialCatalogCategory('/rifugi/lagazuoi/')).toBe('refuge');
  expect(editorialCatalogCategory('/falesie/sito/vie/via-1/')).toBe('climbing');
  expect(editorialCatalogCategory('/trekking/progetto/tappa-1/')).toBe('trek');
  expect(editorialCatalogCategory('/laghi/censiti/lago-1/')).toBe('lake');
  expect(editorialCatalogCategory('/ferrate/fonti/cortina/via-1/')).toBe('ferrata');
  for(const path of ['/rifugi/','/admin/secret/','//evil/rifugi/x/','/rifugi/../','/falesie/x/raw/y/','/rifugi/x/?p=1'])
    expect(editorialCatalogCategory(path)).toBeNull();
  expect(catalogName('SEO title',{name:'Nome vero'},null)).toBe('Nome vero');
});
