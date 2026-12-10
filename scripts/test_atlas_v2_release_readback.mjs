import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {readbackPaths,readbackDigests} from './atlas_v2_release_readback.mjs';
test('readback includes both target and previously deployed files, even for empty rollback',()=>{
 const tile='routes-tiles/it_1_2_3.json',gym='atlas/climbing-gyms-v1.json';
 const paths=readbackPaths([tile,gym],[gym]);
 assert(paths.includes(tile));assert(paths.includes(gym));assert(paths.includes('atlas/refuges-v1.json'));
 assert.deepEqual(readbackPaths([tile,gym],[]),paths);
 assert.equal(paths.filter(p=>p===gym).length,1);
});
test('rejects unknown, traversal, and private paths',()=>{
 for(const bad of ['../private.json','atlas/publication-plan.json','atlas/refuges-v1.json?x=1',null])assert.throws(()=>readbackPaths([bad],[]),/Invalid public publisher paths/);
});
test('hashes built bytes and fails closed if a formerly published file is missing',()=>{
 const root=mkdtempSync(join(tmpdir(),'atlas-readback-')),tile='routes-tiles/it_1_2_3.json';
 try{
  assert.throws(()=>readbackDigests(root,[tile],[]),/ENOENT/);
  for(const path of readbackPaths([tile],[])){
   const target=join(root,path);mkdirSync(dirname(target),{recursive:true});writeFileSync(target,path);
  }
  const plan=readbackDigests(root,[tile],[]);
  assert.equal(plan[tile],createHash('sha256').update(tile).digest('hex'));
  assert(Object.hasOwn(plan,'atlas/publisher-readback-v1.json'));
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('disabled editorial panel does not require the catalog; enabled panel fails closed',()=>{
 const root=mkdtempSync(join(tmpdir(),'atlas-readback-disabled-'));
 try{
  for(const path of readbackPaths([],[],false)){
   const target=join(root,path);mkdirSync(dirname(target),{recursive:true});writeFileSync(target,path);
  }
  assert(!Object.hasOwn(readbackDigests(root,[],[],false),'atlas/editorial-catalog-v1.json'));
  assert.throws(()=>readbackDigests(root,[],[],true),/ENOENT/);
 }finally{rmSync(root,{recursive:true,force:true});}
});
