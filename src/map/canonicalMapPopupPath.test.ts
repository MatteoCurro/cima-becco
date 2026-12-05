import {describe,expect,it} from 'vitest';
import {canonicalMapPopupPath} from './canonicalMapPopupPath';

describe('canonical popup navigation',()=>{
  it('keeps canonical public dossiers unchanged',()=>{
    for(const href of ['/rifugi/rifugio-puez/','/sentieri/%C3%A9tape/','/palestre/king-rock-verona/','/passi/passo-sella/'])
      expect(canonicalMapPopupPath(href)).toBe(href);
  });
  it('rejects nonlocal paths, control characters and normalized segments',()=>{
    for(const href of [null,undefined,'','https://example.test/','//example.test/','/\\example.test/','/a//b','/a/../b','/a/%2e/b','/a/%2fb','/a/%250a','/a/%0a','/a/%20b','/a/%7f','/a/%5C','/a?x=1','/a#x','/a/%','/a/\u001f'])
      expect(canonicalMapPopupPath(href)).toBeNull();
  });
});
