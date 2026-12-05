import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { BOARD_GATES, resolveOrgBoardRollout as decide } from './resolve_org_board_rollout.mjs';

test('Board CLI reads each versioned choice, independent of Media/admin', () => {
  for (const [mode,[file,key]] of Object.entries(BOARD_GATES)) {
    const config = JSON.parse(readFileSync(new URL('../config/' + file, import.meta.url), 'utf8'));
    assert.deepEqual(config, {enabled:Boolean(config.enabled)});
    const out = spawnSync(process.execPath, ['scripts/resolve_org_board_rollout.mjs', mode], {
      env: {...process.env, [key]:'true', CIMABECCO_EDITORIAL_REPOSITORY_FLAG:'true',
        CIMABECCO_EDITORIAL_MEDIA_REPOSITORY_FLAG:'true'}, encoding:'utf8',
    });
    assert.equal(out.status,0,out.stderr);
    assert.equal(out.stdout, String(config.enabled)+'\n');
  }
});

test('private and public can each be enabled alone or together; veto fails closed', () => {
  const flags = [undefined, '', 'true', 'false', 'TRUE', 'invalid'];
  const allowed = v => v === undefined || v === '' || v === 'true';
  for (const privateEnabled of [false,true]) for (const publicEnabled of [false,true])
    for (const p of flags) for (const q of flags) {
      const env = {[BOARD_GATES.private[1]]:p,[BOARD_GATES.public[1]]:q};
      const values = {[BOARD_GATES.private[0]]:{enabled:privateEnabled},[BOARD_GATES.public[0]]:{enabled:publicEnabled}};
      assert.equal(decide('private',file=>values[file],env),privateEnabled&&allowed(p));
      assert.equal(decide('public',file=>values[file],env),publicEnabled&&allowed(q));
    }
  for (const mode of ['private','public']) {
    assert.throws(()=>decide(mode,()=>({enabled:'true'})),/Invalid/);
    assert.throws(()=>decide(mode,()=>{throw new Error('missing or invalid JSON');}),/missing/);
  }
  assert.throws(()=>decide('constructor',()=>({enabled:true})),/Invalid/);
});

test('Pages passes each flag once and keeps its existing upload guard', () => {
  const get = path => readFileSync(new URL('../'+path,import.meta.url),'utf8');
  const y = get('.github/workflows/deploy.yml');
  const expr = (body) => '$'+'{{ '+body+' }}';
  for (const [prefix,selector,output] of [
    ['ORG_PRIVATE_BOARD','private','private_board_enabled'],
    ['ORG_BOARD_PUBLICATION','public','public_board_enabled'],
    ['ORG_DIRECT_COURSE','direct','direct_course_enabled'],
  ]) {
    assert.ok(y.includes('CIMABECCO_'+prefix+'_REPOSITORY_FLAG: '+expr('vars.CIMABECCO_'+prefix+'_ENABLED')));
    assert.ok(y.includes('resolve_org_board_rollout.mjs '+selector));
    assert.equal(y.split('VITE_'+prefix+'_ENABLED:').length,2);
    assert.ok(y.slice(y.indexOf('npm run build')).includes('VITE_'+prefix+'_ENABLED: '+expr('steps.editorial.outputs.'+output)));
  }
  assert.match(y,/check_pages_artifact_budget\.mjs dist[\s\S]*actions\/upload-pages-artifact/);
  assert.match(get('src/components/DossierManagementPage.tsx'),/<OrganizationBoardWorkspaceSlot /);
  for (const file of ['GymsPage.tsx','CaiOrganizationsPage.tsx']) {
    const code=get('src/components/'+file);
    assert.match(code,/<OrganizationPublishedBoardSlot /);
    assert.doesNotMatch(code,/OrganizationBoardWorkspaceSlot|OrganizationPrivateBoard/);
  }
});

test('direct course is independently dark by default and respects each prerequisite', () => {
  const panel='organization-panel-release.json';
  const dossier='organization-dossier-management-release.json';
  const values=Object.fromEntries([...Object.values(BOARD_GATES).map(([file])=>file),panel,dossier].map(file=>[file,{enabled:true}]));
  const env={[BOARD_GATES.direct[1]]:'true'};
  const read=file=>values[file];
  assert.equal(decide('direct',read,env),true);
  for(const key of ['',undefined,'false','TRUE','invalid']){
    assert.equal(decide('direct',read,{[BOARD_GATES.direct[1]]:key}),false);
  }
  for(const file of Object.keys(values)){
    values[file].enabled=false;
    assert.equal(decide('direct',read,env),false,file);
    values[file].enabled=true;
  }
  for(const flag of [BOARD_GATES.private[1],BOARD_GATES.public[1],'CIMABECCO_EDITORIAL_REPOSITORY_FLAG','CIMABECCO_ORG_DOSSIER_MANAGEMENT_REPOSITORY_FLAG']){
    assert.equal(decide('direct',read,{...env,[flag]:'false'}),false,flag);
  }
  assert.equal(decide('direct',read,{[BOARD_GATES.direct[1]]:'false'}),false);
  assert.equal(decide('private',read,{[BOARD_GATES.direct[1]]:'false'}),true);
  assert.equal(decide('public',read,{[BOARD_GATES.direct[1]]:'false'}),true);
});
