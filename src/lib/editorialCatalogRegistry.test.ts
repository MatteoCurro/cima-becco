import {expect,it} from 'vitest';
import {editorialCatalogCategory,catalogName,catalogIdentity,finalizeEditorialCatalog,catalogMatches,sourceIdentityAliases} from './editorialCatalogRegistry.mjs';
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

it('keeps canonical source identity distinct from category and permalink',()=>{
  expect(catalogIdentity('climbing','climbing_route','cragguide:abc')).toEqual({kind:'climbing_route',id:'cragguide:abc',aliases:[]});
  expect(catalogIdentity('village','municipality','municipality:123')).not.toBeNull();
  expect(catalogIdentity('trail','climbing_route','cragguide:abc')).toBeNull();
  expect(catalogIdentity('trail','trail','')).toBeNull();
  expect(sourceIdentityAliases({geonames:'123',wikidata:'Q12',osm:'way/34'})).toEqual(['geonames:123']);
  expect(catalogMatches({name:'Rifugio',territory:'Forlì'},'forli')).toBe(true);
});
it('withholds both conflicting identities and keeps dossiers consultable',()=>{
  const row=(path:string,id:string,archive=false)=>({category:'summit' as const,path,archive,identity:catalogIdentity('summit','summit',id,['geonames:123'])});
  const result=finalizeEditorialCatalog([row('/cime/a/','first-id'),row('/cime/b/','second-id'),row('/cime/c/','archive-id',true)]);
  expect(result.rows.map(r=>r.identity)).toEqual([null,null,null]);
  expect(result.identityAudit.collisions).toHaveLength(2);
  expect(result.identityAudit.counts.summit).toEqual({total:3,identified:0,archive:1,unresolved:2});
});
