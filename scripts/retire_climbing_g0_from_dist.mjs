/** Remove obsolete climbing G0 exports from the website, without deleting
 *  their immutable source history (archived in GitHub and used by import QA).
 *  Must be the LAST build step, after SEO/credits/telemetry generation.
 */
import {existsSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';

const root=process.cwd();
const publicDir=join(root,'dist','data','atlas');
const curated=join(publicDir,'climbing-curated-public-v1.json');
if(!existsSync(curated))throw new Error('Refuse to retire G0 before curated allowlist exists');
const d=JSON.parse(readFileSync(curated,'utf8'));
if(d.schema!=='cimabecco.climbing-curated-public.v1'||d.qualityGate!=='G1'||
   d.publicationEnabled!==true||d.seoIndexable!==false||
   !Array.isArray(d.records)||d.records.length<100||
   !d.counts||d.counts.site<1||d.counts.route<100)
  throw new Error('Refuse to retire G0 without replacement dataset passing quality gates');
const forbidden=['reviewReasons','sourceEvidence','reviewNotes','sourceFacts','service_role','sb_secret_'];
if(forbidden.some(key=>readFileSync(curated,'utf8').includes(key)))
  throw new Error('Review/private fields found in curated public manifest');
const oldNames=[
  'climbing-source-census-g0-v1.json',
  'climbing-openclimbing-all-inventory-source-g0-v1.json',
  'climbing-openclimbing-routes-source-g0-v1.json',
  'climbing-openbeta-routes-source-g0-v1.json',
];
for(const file of oldNames){
  rmSync(join(publicDir,file),{force:true});
  if(existsSync(join(publicDir,file)))throw Error('Old source still in published build: '+file);
}
console.log('CURATED_PUBLIC_ONLY',d.counts,'legacy G0 files excluded from dist:',oldNames.length);
