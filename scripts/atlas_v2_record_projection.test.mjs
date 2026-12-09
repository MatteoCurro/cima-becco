// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {applyRevisionFields,projectDirectRecord,restoreCanonicalRecord} from './atlas_v2_record_projection.mjs';
const sourcePath='public/data/routes-tiles/it_42_10_000.json';
const sourceBlob='b83b75153bd286efeda8c55bf40c218c5c9a39ae';
const document=JSON.parse(readFileSync(new URL('../'+sourcePath,import.meta.url),'utf8'));
const index=document.routes.findIndex(x=>x.slug==='osm-hiking-10410325');
const original=document.routes[index];
const {coordinates,...payload}=original;
const coordHash=createHash('sha256').update(JSON.stringify(coordinates)).digest('hex');
const row={payload,external_fields:{'/coordinates':{source_path:sourcePath,source_blob_sha:sourceBlob,source_pointer:'/routes/'+index+'/coordinates',field_sha256:coordHash,point_count:coordinates.length}}};
const load=()=>document;
const specs=[{field_key:'operator',field_path:['operator'],value_type:'text',max_length:280}];
describe('Atlas V2 direct projection of existing real route contract',()=>{
 it('restores all fields and exact original coordinate ordering',()=>{
  expect(index).toBeGreaterThanOrEqual(0);
  expect(coordHash).toBe('b34917a14a27af2c5cf9359c59e3208a97e13954ae2aa888f44b038f3a094fb2');
  expect(coordinates).toHaveLength(43);
  expect(projectDirectRecord(row,load,original)).toEqual(original);
 });
 it('changes only the intended field, preserves unknown fields and does not mutate sources',()=>{
  const edited=projectDirectRecord(row,load,original,specs,{operator:'Private test'});
  expect(edited).toEqual({...original,operator:'Private test'});
  expect(edited.coordinates).toEqual(coordinates);
  expect(row.payload.operator).toEqual(original.operator);
  expect(edited.coordinates).not.toBe(coordinates);
 });
 it('rejects altered field content and wrong adapter',()=>{
  const broken=structuredClone(document);broken.routes[index].coordinates[0][0]+=0.01;
  expect(()=>restoreCanonicalRecord(row,()=>broken)).toThrow('checksum');
  expect(()=>projectDirectRecord(row,load,{...original,name:'Different published name'})).toThrow('adapter');
 });
 it('rejects unknown fields, geometry editing, wrong types and dangerous paths',()=>{
  expect(()=>applyRevisionFields(original,specs,{unknown:'x'})).toThrow('Unmapped');
  expect(()=>applyRevisionFields(original,specs,{operator:42})).toThrow('type');
  expect(()=>applyRevisionFields(original,[{field_key:'g',field_path:['coordinates'],value_type:'text'}],{g:'x'})).toThrow('Immutable');
  expect(()=>applyRevisionFields(original,[{field_key:'x',field_path:['__proto__','bad'],value_type:'text'}],{x:'x'})).toThrow('Unsafe');
  expect(applyRevisionFields(original,specs,{operator:null})).toEqual({...original,operator:null});
 });
});
