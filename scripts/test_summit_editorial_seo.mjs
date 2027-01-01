import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {runInNewContext} from 'node:vm';
import {semanticPage} from './seo_semantics.mjs';

const read=name=>JSON.parse(readFileSync(new URL('../public/data/atlas/'+name,import.meta.url),'utf8'));
// Exercise the actual two summit renderer loops in build_seo, keeping other
// atlas datasets out of this focused regression test.
const source=readFileSync(new URL('./build_seo.mjs',import.meta.url),'utf8');
const start=source.indexOf('// Source-verified alpine summit dossiers');
const end=source.indexOf('if(summits.length||c2cSummits.length)',start);
assert.ok(start>=0&&end>start,'summit rendering block is available');
const block=source.slice(start,end);
const real=read('summits-v1.json').entities;
const achternock=real.find(e=>e.slug==='achternock');
const fallback=real.find(e=>e.slug!=='achternock');
assert.ok(achternock&&fallback);
const c2c={id:'c2c:waypoint:12345',slug:'test-c2c-summit',slugAliases:['c2c-12345'],name:'Test C2C summit',sourceIds:{camptocamp:'12345'},geo:{point:{lat:46,lng:11}},facts:{elevationM:{value:2500}},shortSummary:'Old C2C narrative'};
const approved='Testo CMS della vetta, con descrizione verificata.\n\nSecondo paragrafo: <script> & contesto.';
const SITE='https://www.cimabecco.it',DIST='/tmp/summit-render-test';
const escape=s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const outputs=new Map(),aliasFiles=new Map(),calls=[];
runInNewContext(block,{
 summits:[achternock,fallback],c2cSummits:[c2c],publishedSummitLegacySlugs:new Set([achternock.slugAliases[0],fallback.slugAliases[0]]),
 atlasReleaseDelta:{editorialDescription:(kind,id)=>{calls.push([kind,id]);return id===achternock.id||id===c2c.id?approved:null;}},
 SITE,DIST,escape,metres:h=>h+' m',sourceIdentityAliases:()=>[],catalogTerritory:()=>null,
 page:p=>outputs.set(p.path,p),breadcrumbLd:()=>({'@type':'BreadcrumbList'}),crumbs:()=>'',appLink:p=>p,
 placeUrlBySlug:new Map(),pages:[],mkdirSync:()=>{},writeFileSync:(path,value)=>aliasFiles.set(path,value),join,dirname,existsSync:()=>false
});
assert.equal(calls.length,3);
assert.ok(calls.every(([kind,id])=>kind==='summit'&&[achternock.id,fallback.id,c2c.id].includes(id)));
for(const e of [achternock,c2c]){
 const page=outputs.get('cime/'+e.slug+'/');assert.ok(page);
 assert.equal(page.atlas.id,e.id);
 assert.equal(page.noindex===true,e===c2c);
 for(const paragraph of approved.split('\n\n'))assert.equal(page.body.split(escape(paragraph)).length,2);
 const legacy=e===c2c?e.shortSummary:e.textSources.find(t=>t.text&&t.sourceUrl)?.text;
 assert.ok(legacy&&!page.body.includes(escape(legacy)));
 assert.ok(page.body.includes('Quota')&&page.body.includes('Esplora la cima sulla mappa'));
 const out=semanticPage({...page,site:SITE});
 assert.ok(out.description.length<=160&&out.description.includes('Testo CMS della vetta'));
 const entity=out.jsonLd['@graph'].find(n=>n['@type']==='Landform');
 assert.equal(entity.description,approved);assert.equal(entity.geo.latitude,e.geo.point.lat);
 assert.ok(!page.body.includes('<script>'));
}
const original=outputs.get('cime/'+fallback.slug+'/');assert.equal(original.seo.approvedDescription,null);
assert.ok(original.body.includes(escape(fallback.textSources.find(t=>t.text&&t.sourceUrl).text)));
assert.ok([...aliasFiles.values()].every(s=>s.includes('noindex,follow')&&s.includes('rel="canonical"')));
console.log('Summit editorial SEO: real GeoNames and C2C renderer loops, IDs, text, schema, aliases, fallback passed.');
