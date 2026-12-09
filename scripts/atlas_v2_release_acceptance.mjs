import fs from 'node:fs';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {isDeepStrictEqual as equal} from 'node:util';
const pack=JSON.parse(fs.readFileSync('build/atlas-v2-shadow/approved-delta.json','utf8'));
assert.equal(pack.plan.complete,true);
assert.equal(pack.plan.requests.length,1);
for(const f of pack.files){
 const result=JSON.parse(fs.readFileSync(join('dist/data',f.path),'utf8'));
 assert(equal(result,f.data),'Published representation differs from accepted candidate');
 const r=(Array.isArray(result)?result:result.routes).find(r=>r.slug==='osm-hiking-10410325');
 assert.equal(r.operator,'CMS shadow acceptance only');
}
const catalog=JSON.parse(fs.readFileSync('dist/data/atlas/editorial-catalog-v1.json','utf8'));
assert(catalog.rows.some(r=>r.identity?.kind==='trail'&&r.identity.id==='osm-hiking-10410325'));
assert(fs.existsSync('dist/route/osm-hiking-10410325/index.html'));
assert(fs.existsSync('dist/amministrazione/index.html'));
assert(fs.existsSync('dist/sitemap-index.xml'));
assert(!fs.existsSync('dist/data/publication-plan.json'));
assert(!fs.existsSync('dist/data/approved-delta.json'));
console.log(JSON.stringify({releaseBuild:true,verifiedChangedFiles:pack.files.length,realDossier:true,editorialCatalog:true,sitemap:true,published:false}));
