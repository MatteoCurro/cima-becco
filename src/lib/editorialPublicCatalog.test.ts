import {expect,it} from 'vitest';
import {parsePublicEditorialCatalog} from './editorialPublicCatalog';
const row=(path:string,id:string,aliases:string[]=[])=>({category:'summit',name:'Cima',path,archive:false,identity:{kind:'summit',id,aliases}});
it('rejects duplicate canonical keys even with distinct dossier paths',()=>{
  expect(()=>parsePublicEditorialCatalog({version:1,rows:[row('/cime/a/','id-123'),row('/cime/b/','id-123')]})).toThrow('Identità ambigua');
});
it('rejects source alias collisions while retaining unresolved dossiers',()=>{
  expect(()=>parsePublicEditorialCatalog({version:1,rows:[row('/cime/a/','id-123',['geonames:123']),row('/cime/b/','id-456',['geonames:123'])]})).toThrow('Identità ambigua');
  expect(parsePublicEditorialCatalog({version:1,rows:[row('/cime/a/','id-123'),{...row('/cime/b/','id-456'),identity:null}]})).toHaveLength(2);
});
