import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {mergeRefugesForSeo} from './merge_refuges_for_seo.mjs';
import {mergeSheltersForSeo} from './merge_shelters_for_seo.mjs';
import {applyRuralStructureEvidence} from '../src/lib/ruralStructureEvidence.js';
import {shelterEditorialRows} from '../src/lib/shelterEditorialIdentity.mjs';

const read=path=>JSON.parse(readFileSync(join('public/data',path),'utf8'));
const places=applyRuralStructureEvidence(mergeSheltersForSeo(mergeRefugesForSeo(
  read('alpine-places.json').places,read('atlas/refuges-v1.json')),
  read('atlas/shelters-v1.json')),read('atlas/alpine-structure-evidence-v1.json'));
// Match the canonical local dossier publication predicate in build_seo.mjs.
const report=shelterEditorialRows(places.filter(place=>/^(?:osm-[nwr]-\d+|cai-\d+)$/.test(place.slug)||place.sourceIds?.official));
const expected=[['refuge','osm:way:200336118'],['bivouac','osm:way:199054410']];
if(!expected.every(([kind,id])=>report.rows.some(row=>row.kind===kind&&row.atlas_id===id)))throw Error('Pilot identity lost during reconciliation');
if(report.rows.length<100)throw Error('Incomplete source inventory');
const out=process.argv[2]??'tmp/shelter-editorial-qa';
mkdirSync(out,{recursive:true});
writeFileSync(join(out,'registry.json'),JSON.stringify(report,null,2));
const payload=JSON.stringify(report.rows).replaceAll("'","''");
writeFileSync(join(out,'seed.sql'),"begin;\nselect cima_cms_private.seed_shelter_catalog('"+payload+"'::jsonb);\ncommit;\n");
console.log(JSON.stringify({refuges:report.rows.filter(row=>row.kind==='refuge').length,bivouacs:report.rows.filter(row=>row.kind==='bivouac').length,excluded:report.excluded.length}));
