import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createAlpinePlacePatches,reconcileAuditedAlpinePlaces,AUDITED_ALPINE_PLACES_CURRENT_SHA} from './atlas_v2_alpine_places_reconcile.mjs';
import {applyRevisionFields} from '../src/lib/atlasV2Projection.mjs';
const canonical=v=>Array.isArray(v)?'['+v.map(canonical).join(',')+']':v!==null&&typeof v==='object'?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}':JSON.stringify(v);
const hash=v=>createHash('sha256').update(canonical(v)).digest('hex');
const [pinnedPath,currentPath]=process.argv.slice(2);
assert(pinnedPath&&currentPath,'Provide verified pinned and current public/data/alpine-places.json');
const old=JSON.parse(readFileSync(pinnedPath,'utf8')),current=JSON.parse(readFileSync(currentPath,'utf8'));
assert.equal(hash(current),AUDITED_ALPINE_PLACES_CURRENT_SHA);
const candidate=structuredClone(old);
const inputs=[
 [18,'osm:way:36021788','Inagibile: presenza di amianto e lesioni strutturali segnalate dal proprietario SAG (verifica 1 gennaio 2027). Non entrare.'],
 [24,'osm:node:12192880691','Ricovero di sola emergenza alpinistica, non destinato a pernottamenti programmati.']
];
const expected=structuredClone(current);
const requests=inputs.map(([idx,atlas_id,value])=>{
 const row=candidate.places[idx],live=expected.places.find(x=>x.osmUrl===row.osmUrl);
 assert.equal('osm:'+row.osmUrl.split('/').slice(-2).join(':'),atlas_id);
 assert.deepEqual(row,live);
 assert(!Object.hasOwn(row,'facts'));
 const q={kind:'bivouac',atlas_id,source_path:'public/data/alpine-places.json',source_pointer:'/places/'+idx,queued_fields:{'fact:openingHoursReported':value},specs:[{field_key:'fact:openingHoursReported',field_path:['facts','openingHoursReported','value'],value_type:'text',label:'Orari e apertura'}]};
 candidate.places[idx]=applyRevisionFields(row,q.specs,q.queued_fields);
 expected.places[expected.places.indexOf(live)]=applyRevisionFields(live,q.specs,q.queued_fields);
 return q;
});
const entry={path:'alpine-places.json',data:candidate,base_sha256:hash(old),legacy_place_field_patches:createAlpinePlacePatches(old,candidate,requests)};
const merged=reconcileAuditedAlpinePlaces(current,entry,requests,hash);
assert.deepEqual(merged,expected);
assert.equal(merged.places.length,2383);
const added=current.places.filter(x=>!old.places.some(r=>r.osmUrl===x.osmUrl));
assert.equal(added.length,6);
assert(added.every(x=>merged.places.some(y=>canonical(x)===canonical(y))));
let modified=0;const originals=new Map(old.places.map(x=>[x.osmUrl,x]));
for(const row of current.places){const previous=originals.get(row.osmUrl);if(previous&&canonical(previous)!==canonical(row))modified++;}
assert.equal(modified,1006);
assert.throws(()=>reconcileAuditedAlpinePlaces({...current,unexpected:true},entry,requests,hash),/unattested drift/);
assert.throws(()=>reconcileAuditedAlpinePlaces(current,entry,[],hash),/identity mismatch/);
const missing=structuredClone(entry);missing.legacy_place_field_patches.pop();
assert.throws(()=>reconcileAuditedAlpinePlaces(current,missing,requests,hash),/baseline mismatch/);
const wrong=structuredClone(entry);wrong.legacy_place_field_patches[0].changes[0].from={present:true,value:'different'};
assert.throws(()=>reconcileAuditedAlpinePlaces(current,wrong,requests,hash),/conflict|baseline mismatch/);
const unauth=structuredClone(candidate);unauth.places[18].name='Unapproved';
assert.throws(()=>createAlpinePlacePatches(old,unauth,requests),/projection mismatch/);
const duplicate=structuredClone(entry);duplicate.legacy_place_field_patches.push(duplicate.legacy_place_field_patches[0]);
assert.throws(()=>reconcileAuditedAlpinePlaces(current,duplicate,requests,hash),/identity mismatch/);
console.log(JSON.stringify({pinned:old.places.length,current:current.places.length,added:added.length,independentChanged:modified,patches:entry.legacy_place_field_patches.length,result:'preserved'}));
