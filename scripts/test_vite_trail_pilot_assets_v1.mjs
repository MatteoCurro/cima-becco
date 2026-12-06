import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { trailPilotAssets } from './vite_trail_pilot_assets.mjs';

const emit = plugin => {
  const events=[];
  plugin.generateBundle.call({emitFile: asset => events.push(asset.fileName)});
  return events;
};
test('unflagged builds emit no sample, flagged builds require a complete pack', () => {
  assert.deepEqual(emit(trailPilotAssets({})),[]);
  assert.throws(()=>trailPilotAssets({VITE_TRAIL_REGION_NETWORK_PILOT:'true'}),/requires/);
  assert.throws(()=>trailPilotAssets({VITE_TRAIL_AREA_PILOT:'true'}),/CB_TRAIL_PILOT_PACK/);
});
test('listed assets emit at existing data base; stale/corrupt/missing cells fail closed', () => {
  const dir=mkdtempSync(join(tmpdir(),'trail-v1-'));
  try {
    const bytes='[]', filename='cell-105_336-'+createHash('sha256').update(bytes).digest('hex').slice(0,12)+'.json';
    const env={VITE_TRAIL_AREA_PILOT:'true',CB_TRAIL_PILOT_PACK:dir};
    writeFileSync(join(dir,'manifest.json'), JSON.stringify({version:1,dataset:'italy-legacy-pilot-not-complete',
      degrees:.125,cells:{'105:336':filename,'105:337':null}}));
    assert.throws(()=>trailPilotAssets(env),/ENOENT/);
    const f=join(dir,filename);
    writeFileSync(f,bytes);
    assert.deepEqual(emit(trailPilotAssets(env)),['data/trail-search-pilot-v1/manifest.json',
      'data/trail-search-pilot-v1/'+filename]);
    writeFileSync(f,'{}');
    assert.throws(()=>trailPilotAssets(env),/digest mismatch/);
  } finally { rmSync(dir,{recursive:true}); }
});
