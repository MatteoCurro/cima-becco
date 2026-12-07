import {describe,expect,it} from 'vitest';
import {gpxWorkspaceEnabled} from './gpxRelease';

const open = {
  production:true,versioned:true,fixtureEnabled:false,accountsEnabled:true,
  accountWorkspaceEnabled:true,editorialAdminEnabled:true,
};

describe('GPX release',()=>{
  it('ignores the fixture flag while the versioned production switch is off',()=>{
    expect(gpxWorkspaceEnabled({...open,versioned:false,fixtureEnabled:true})).toBe(false);
  });
  it('requires accounts, personal workspace and admin moderation in production',()=>{
    expect(gpxWorkspaceEnabled(open)).toBe(true);
    for(const key of ['accountsEnabled','accountWorkspaceEnabled','editorialAdminEnabled'] as const) {
      expect(gpxWorkspaceEnabled({...open,[key]:false})).toBe(false);
    }
  });
  it('requires explicit fixture activation outside production',()=>{
    expect(gpxWorkspaceEnabled({...open,production:false})).toBe(false);
    expect(gpxWorkspaceEnabled({...open,production:false,versioned:false,fixtureEnabled:true})).toBe(true);
  });
});
