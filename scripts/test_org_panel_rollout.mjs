import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { resolveOrgPanelRollout as decide } from './resolve_org_panel_rollout.mjs';

test('a dark release remains OFF even with a legacy variable set true',()=>{
  for (const setting of [undefined,'','true','false','unexpected','TRUE'])
    assert.equal(decide({enabled:false},setting),false);
});
test('a versioned ON needs an absent/true flag; an explicit false always vetoes',()=>{
  assert.equal(decide({enabled:true}),true);
  assert.equal(decide({enabled:true},'true'),true);
  for (const setting of ['false','unexpected','TRUE','false ',' true'])
    assert.equal(decide({enabled:true},setting),false);
});
test('malformed release config blocks the deployment before Vite runs',()=>{
  for (const config of [null,{},[],{enabled:'true'},{enabled:true,extra:true}])
    assert.throws(()=>decide(config),/Invalid organization panel release configuration/);
});
test('the Pages job passes the one resolved result into the shared Vite and static build',()=>{
  const workflow=readFileSync(new URL('../.github/workflows/deploy.yml',import.meta.url),'utf8');
  assert.match(workflow,/id: editorial\b[\s\S]*CIMABECCO_EDITORIAL_REPOSITORY_FLAG: \$\{\{ vars\.CIMABECCO_EDITORIAL_ADMIN_ENABLED \}\}/);
  assert.match(workflow,/npm run build[\s\S]*VITE_EDITORIAL_ADMIN_ENABLED: \$\{\{ steps\.editorial\.outputs\.enabled \}\}/);
  assert.equal(workflow.match(/^ *VITE_EDITORIAL_ADMIN_ENABLED:/gm)?.length,1);
});
