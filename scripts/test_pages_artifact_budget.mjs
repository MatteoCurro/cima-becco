import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assessPagesBudget,measurePageFiles,measurePageTar } from './check_pages_artifact_budget.mjs';

test('strict uncompressed budgets, with a warning zone before rejection',()=>{
  assert.equal(assessPagesBudget(849_999_999,949_999_999).state,'pass');
  assert.equal(assessPagesBudget(850_000_000,900_000_000).state,'warn');
  assert.equal(assessPagesBudget(10,950_000_000).state,'warn');
  assert.equal(assessPagesBudget(900_000_000,999_999_999).state,'warn');
  assert.equal(assessPagesBudget(900_000_001).state,'fail');
  assert.equal(assessPagesBudget(800_000_000,1_000_000_000).state,'fail');
});
test('counts normal and hidden static files and TAR padding, not excluded repository metadata',async()=>{
  const root=mkdtempSync(join(tmpdir(),'pages-budget-test-'));
  try{
    mkdirSync(join(root,'nested')); mkdirSync(join(root,'.github'));
    writeFileSync(join(root,'nested','index.html'),'HTML');
    writeFileSync(join(root,'.nojekyll'),'');
    writeFileSync(join(root,'.github','excluded.txt'),'not part of upload');
    assert.deepEqual(measurePageFiles(root),{files:2,bytes:4});
    const tarBytes=await measurePageTar(root);
    assert.ok(tarBytes>4 && tarBytes%512===0);
    symlinkSync('nested/index.html',join(root,'link'));
    assert.throws(()=>measurePageFiles(root),/non-regular file/);
  }finally{rmSync(root,{recursive:true,force:true});}
});
