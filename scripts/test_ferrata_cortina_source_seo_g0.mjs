import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {renderCortinaSourceSeo} from './ferrata_cortina_source_seo_g0.mjs';

const root=process.cwd();
const id=JSON.parse(readFileSync(join(root,'data/snapshots/ferrata-cortina-official-article-identities-2026-11-29-g0.json'),'utf8'));
const facts=JSON.parse(readFileSync(join(root,'data/snapshots/ferrata-cortina-official-tour-facts-2026-11-29-g0.json'),'utf8'));
const clone=x=>structuredClone(x);
const makePage=()=>{
 const output=[];
 const run=renderCortinaSourceSeo({
  identities:id,facts,page:p=>output.push(p),
  escape:s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;')
    .replaceAll('>','&gt;').replaceAll('"','&quot;'),
  crumbs:()=>'<nav></nav>',
  breadcrumbLd:()=>({'@type':'BreadcrumbList',itemListElement:[]}),
  site:'https://www.cimabecco.it',
 });
 return {run,output};
};
const {run,output}=makePage();
assert.equal(run.count,26);
assert.equal(run.named,22);
assert.equal(run.trail,3);
assert.equal(run.composite,1);
assert.ok(output.every(p=>p.noindex===true));
assert.ok(output.every(p=>p.path.startsWith('ferrate/fonti/cortina/')));
assert.equal(new Set(output.map(p=>p.path)).size,26);
assert.ok(output.every(p=>p.body.includes('Non identifica una ferrata tecnica G2')));
assert.ok(output.every(p=>p.body.includes('Non georeferenziata')));
assert.ok(output.every(p=>!p.body.includes('LineString')&&!p.body.includes('latitude')));
assert.equal(output.find(p=>p.path.endsWith('via-ferrata-vandelli/'))?.body.includes('Non disponibile'),true);
for(const row of output){
 assert.ok(row.jsonLd['@graph'].some(x=>x['@type']==='WebPage'));
 assert.ok(!row.jsonLd['@graph'].some(x=>x['@type']==='TouristAttraction'||x['@type']==='Route'));
}
const bad=clone(id);
bad.sourceArticles[0].sourceUrl='https://example.test/fake';
assert.throws(()=>renderCortinaSourceSeo({...{
 identities:bad,facts,page:()=>{},escape:String,crumbs:()=>'',breadcrumbLd:()=>({}),
 site:'https://www.cimabecco.it'}}),/rejects/);
const wrong=clone(facts);
wrong.facts[0][1]=-1;
assert.throws(()=>renderCortinaSourceSeo({
 identities:id,facts:wrong,page:()=>{},escape:String,crumbs:()=>'',breadcrumbLd:()=>({}),
 site:'https://www.cimabecco.it'
}),/Invalid/);
console.log('Ferrata Cortina source G0: 26 unique SSR noindex pages, 0 indexed, 0 geographic or technical access claims');
