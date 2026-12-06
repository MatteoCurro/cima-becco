import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolveOrgPanelRollout as decide, resolveOrgMediaRollout as decideMedia, resolveOrgMediaWorkspaceRollout as workspace } from './resolve_org_panel_rollout.mjs';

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

test('contacts use a versioned switch and remain OFF if the panel is disabled', () => {
  const script=new URL('./resolve_org_panel_rollout.mjs',import.meta.url);
  const config=JSON.parse(readFileSync(new URL('../config/organization-contacts-release.json',import.meta.url),'utf8'));
  const panel=JSON.parse(readFileSync(new URL('../config/organization-panel-release.json',import.meta.url),'utf8'));
  const run=flag=>execFileSync(process.execPath,[decodeURIComponent(script.pathname),'--contacts'],{
    encoding:'utf8',env:{...process.env,CIMABECCO_EDITORIAL_REPOSITORY_FLAG:flag},
  }).trim();
  assert.equal(run('true'), String(panel.enabled && config.enabled));
  assert.equal(run('false'),'false');
  assert.equal(run('unexpected'),'false');
  const yaml=readFileSync(new URL('../.github/workflows/deploy.yml',import.meta.url),'utf8');
  assert.match(yaml,/resolve_org_panel_rollout\.mjs --contacts/);
  assert.match(yaml,/npm run build[\s\S]*VITE_EDITORIAL_ORG_CONTACTS_ENABLED: \$\{\{ steps\.editorial\.outputs\.contacts_enabled \}\}/);
});
test('Media file OFF always wins, even with both repository variables true',()=>{
  assert.equal(decideMedia({enabled:true},'true',{enabled:false},'true'),false);
});
test('Media can only be ON if its own setting and the existing panel gate permit it',()=>{
  assert.equal(decideMedia({enabled:true},undefined,{enabled:true},'true'),true);
  assert.equal(decideMedia({enabled:false},'true',{enabled:true},'true'),false);
  assert.equal(decideMedia({enabled:true},'false',{enabled:true},'true'),false);
});
test('Media false or malformed repository variable vetoes its own ON config',()=>{
  for (const setting of ['false','unexpected','TRUE','false ',' true'])
    assert.equal(decideMedia({enabled:true},undefined,{enabled:true},setting),false);
  assert.throws(()=>decideMedia({enabled:true},undefined,{enabled:'true'},undefined),/Invalid organization panel release configuration/);
});
test('Pages passes a separate versioned Media resolution to Vite',()=>{
  const workflow=readFileSync(new URL('../.github/workflows/deploy.yml',import.meta.url),'utf8');
  assert.match(workflow,/CIMABECCO_EDITORIAL_MEDIA_REPOSITORY_FLAG: \$\{\{ vars\.CIMABECCO_EDITORIAL_MEDIA_ENABLED \}\}/);
  assert.match(workflow,/resolve_org_panel_rollout\.mjs --media/);
  assert.match(workflow,/npm run build[\s\S]*VITE_EDITORIAL_MEDIA_ENABLED: \$\{\{ steps\.editorial\.outputs\.media_enabled \}\}/);
  assert.equal(workflow.match(/^ *VITE_EDITORIAL_MEDIA_ENABLED:/gm)?.length,1);
  const config=JSON.parse(readFileSync(new URL('../config/organization-media-release.json',import.meta.url),'utf8'));
  assert.equal(decideMedia({enabled:true},'true',config,'true'),config.enabled);
  assert.ok(typeof config.enabled==='boolean');
});

test('dossier workspace keeps a separate versioned setting, alongside the budget and Media gates',()=>{
  const workflow=readFileSync(new URL('../.github/workflows/deploy.yml',import.meta.url),'utf8');
  assert.match(workflow,/CIMABECCO_ORG_DOSSIER_MANAGEMENT_REPOSITORY_FLAG: \$\{\{ vars\.CIMABECCO_ORG_DOSSIER_MANAGEMENT_ENABLED \}\}/);
  assert.match(workflow,/resolve_org_panel_rollout\.mjs --dossier-management/);
  assert.match(workflow,/npm run build[\s\S]*VITE_ORG_DOSSIER_MANAGEMENT_ENABLED: \$\{\{ steps\.editorial\.outputs\.dossier_management_enabled \}\}/);
  assert.equal(workflow.match(/^ *VITE_ORG_DOSSIER_MANAGEMENT_ENABLED:/gm)?.length,1);
  assert.match(workflow,/check_pages_artifact_budget\.mjs dist[\s\S]*actions\/upload-pages-artifact/);
  const config=JSON.parse(readFileSync(new URL('../config/organization-dossier-management-release.json',import.meta.url),'utf8'));
  assert.equal(decide(config, 'true'), config.enabled);
  assert.equal(decide(config, 'false'), false);
  assert.equal(decide({enabled:false}, 'true'),false);
});

test('unified Media is separately reversible and never enables a disabled panel',()=>{
  assert.equal(workspace(true,{enabled:false},'true'),false);
  assert.equal(workspace(false,{enabled:true},'true'),false);
  assert.equal(workspace(true,{enabled:true},undefined),true);
  assert.equal(workspace(true,{enabled:true},'false'),false);
  assert.equal(workspace(true,{enabled:true},'TRUE'),false);
});

test('Pages wires the unified workspace flag without changing the existing Media switch',()=>{
  const yaml=readFileSync(new URL('../.github/workflows/deploy.yml',import.meta.url),'utf8');
  assert.match(yaml,/resolve_org_panel_rollout\.mjs --media-workspace/);
  const expr=(value)=>'$'+'{{ '+value+' }}';
  assert.ok(yaml.includes('VITE_EDITORIAL_ADMIN_WORKSPACE_ENABLED: '+expr('steps.editorial.outputs.media_workspace_enabled')));
  const config=JSON.parse(readFileSync(new URL('../config/organization-media-workspace-release.json',import.meta.url),'utf8'));
  assert.equal(typeof config.enabled,'boolean');
  assert.match(yaml,/check_pages_artifact_budget\.mjs dist/);
});
