import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {renderFerrataSeo} from './ferrata_seo_v1.mjs';
import {renderReviewedVieFerrateSeo} from './ferrata_vieferrate_reviewed_seo_v1.mjs';
import {semanticPage} from './seo_semantics.mjs';

const read=name=>JSON.parse(readFileSync(new URL('../public/data/atlas/'+name,import.meta.url),'utf8'));
const official=read('ferrata-dossiers-v1.json');
const reviewed=read('ferrata-vieferrate-reviewed-v1.json');
const ordinary=official.entities[0];
const astaldi=reviewed.entities.find(e=>/astaldi/i.test(e.slug));
assert.ok(ordinary&&astaldi);
const approved='Nuovo contesto pubblico, con una cengia e un riferimento documentato.\n\nAccesso verificato e rientro documentato; nessun percorso garantito.\n\nTest di escaping <script> & fonte.';
const escape=s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const site='https://www.cimabecco.it',pages=new Map();
const page=p=>pages.set(p.path,p);
const options={page,escape,crumbs:()=>'',breadcrumbLd:()=>({'@type':'BreadcrumbList'}),site,
  editorialDescription:id=>id===ordinary.id||id===astaldi.canonicalId?approved:null};
renderFerrataSeo({release:official,...options});
renderReviewedVieFerrateSeo({release:reviewed,knownSlugs:new Set(official.entities.map(e=>e.slug)),...options});
for(const [e,legacy] of [[ordinary,[ordinary.shortSummary,ordinary.description,ordinary.approachDescription,ordinary.returnDescription]],[astaldi,[astaldi.editorial.summary,astaldi.editorial.ferrata,astaldi.editorial.approach,astaldi.editorial.return]]]){
  const page=pages.get('ferrate/'+e.slug+'/');
  assert.equal(page.noindex,false);
  assert.equal(page.seo.approvedDescription,approved);
  for(const paragraph of approved.split('\n\n')){
    assert.equal(page.body.split(escape(paragraph)).length,2,'each approved paragraph appears in visible HTML exactly once');
  }
  for(const text of legacy)assert.ok(!page.body.includes(escape(text)),'old descriptions do not appear in parallel');
  assert.ok(!page.body.includes('fonti-e-crediti/'),'credits link lives only in the global footer, not dossier body');
  assert.ok(!page.body.includes('<script>'));
  const metadata=semanticPage({...page,site});
  assert.ok(metadata.description.length<=160&&metadata.description.includes('Nuovo contesto pubblico'));
  const entity=metadata.jsonLd['@graph'].find(n=>n['@type']==='Place');
  assert.equal(entity.description,approved);
  assert.ok(entity.geo&&entity.additionalProperty.length);
  assert.ok(metadata.jsonLd['@graph'].find(n=>n['@type']==='WebPage').citation);
}
const fallback=reviewed.entities.find(e=>e!==astaldi);
const oldPage=pages.get('ferrate/'+fallback.slug+'/');
assert.equal(oldPage.seo.approvedDescription,null);
assert.ok(oldPage.body.includes(escape(fallback.editorial.approach))&&oldPage.body.includes(escape(fallback.editorial.return)));
assert.equal(oldPage.noindex,false);
console.log('Ferrata editorial SEO: approved static body, exact identity, escaping, meta/schema, fallback and technical data verified.');
