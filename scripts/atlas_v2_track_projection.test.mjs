import {test} from 'vitest';
import assert from 'node:assert/strict';
import {projectTrack,extendTrackTile} from './atlas_v2_track_projection.mjs';
import {execFileSync} from 'node:child_process';
const raw='<gpx><trk><trkseg><trkpt lat="45" lon="11"><ele>100</ele></trkpt><trkpt lat="45.001" lon="11.001"><ele>120</ele></trkpt></trkseg></trk></gpx>';
const parse=xml=>JSON.parse(execFileSync('python3',['scripts/atlas_v2_parse_gpx.py'],{input:xml,stdio:['pipe','pipe','pipe']}));
test('original points and elevation, immutable route identity and recalculated tile bounds',()=>{
 const p=parse(raw);assert.deepEqual(p.coordinates,[[11,45,100],[11.001,45.001,120]]);assert.equal(p.gainM,20);
 const original={slug:'real',source:'curated',sourceUrl:'https://example.org/',coordinates:[[10,44,0],[10,44.01,0]],stops:[{}],gpxUrl:'/old.gpx',venueSlugs:['old']};
 const t=projectTrack(original,p,{author:'Author',license:'CC-BY-4.0',sha256:'a'.repeat(64),revision:1});
 assert.equal(t.slug,'real');assert.equal(t.sourceUrl,original.sourceUrl);assert(!('gpxUrl' in t));assert(!('stops' in t));assert.equal(original.coordinates[0][0],10);
 const m={lookup:{real:'it_44_10'},tiles:[{id:'it_44_10',bbox:[44,10,45,11]}]};
 extendTrackTile(m,'real',t.coordinates);assert.deepEqual(m.tiles[0].bbox,[44,10,45.001,11.001]);
});
test('refuse disconnected, out-of-scope and XML entity tracks',()=>{
 for(const bad of ['<gpx><trk><trkseg/><trkseg/></trk></gpx>','<!DOCTYPE gpx><gpx/>',raw.replace('lat="45"','lat="90"')])assert.throws(()=>parse(bad));
 const noEle=parse(raw.replaceAll(/<ele>.*?<\/ele>/g,''));assert.equal(noEle.elevationAvailable,false);
});
