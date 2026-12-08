import {expect,it} from 'vitest';
import {isProfileCoverPath} from './ProfileCover';
it('rejects foreign, arbitrary and malformed cover paths',()=>{
  const owner='00000000-0000-4000-8000-000000000001',file='00000000-0000-4000-8000-000000000002.jpg';
  expect(isProfileCoverPath(owner,owner+'/'+file)).toBe(true);
  for(const path of ['https://example.test/a.jpg','00000000-0000-4000-8000-000000000003/'+file,owner+'/../'+file,owner+'/x.jpg',owner+'/'+file+'.png',null])
    expect(isProfileCoverPath(owner,path)).toBe(false);
});
