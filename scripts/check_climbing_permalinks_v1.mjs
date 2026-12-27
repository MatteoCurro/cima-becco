/** Verify every G1 climbing link resolves to an actual noindex HTML shell.
 * Run after build_seo; fail deploy rather than leave thousands of deep 404s.
 */
import {existsSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {buildClimbingPermalinks} from '../src/lib/climbingPermalinks.mjs';
import {climbingSearchSites} from './seo_index_policy.mjs';

const root=process.cwd();
const src=join(root,process.env.ATLAS_V2_RELEASE_MODE==='shadow'&&process.env.ATLAS_V2_RELEASE_DELTA_FILE?'dist':'public','data/atlas/climbing-curated-public-v1.json');
const dist=join(root,'dist');
if(!existsSync(src))throw Error('Missing reviewed climbing G1 catalog');
const manifest=JSON.parse(readFileSync(src,'utf8'));
if(manifest.schema!=='cimabecco.climbing-curated-public.v1'||
   manifest.qualityGate!=='G1'||manifest.seoIndexable!==false||
   manifest.individualSeoPagesEnabled!==false||
   !Array.isArray(manifest.records))throw Error('Climbing source publication gate failed');
const registry=buildClimbingPermalinks(manifest.records);
if(registry.rows.length!==manifest.records.length)throw Error('Climbing permalink inventory incomplete');
const index=join(dist,'falesie','index.html');
if(!existsSync(index))throw Error('Missing /falesie/ index.html');
const sitemap=readFileSync(join(dist,'sitemap.xml'),'utf8');
const searchSites=new Set(climbingSearchSites(manifest.records,registry));
let checked=0;
for(const entry of registry.rows){
  if(entry.path.includes('cragguide')||entry.path.includes('openclimbing')||
     entry.path.includes('osm:'))throw Error('Provider leaked into climbing permalink '+entry.path);
  const filename=join(dist,entry.path.replace(/^\/|\/$/g,''),'index.html');
  if(!existsSync(filename))throw Error('Climbing direct link will 404: '+entry.path);
  const html=readFileSync(filename,'utf8');
  if(!html.includes('id="root"')||html.includes('<meta name="robots" content="noindex,follow">')===searchSites.has(entry.path)||
     !html.includes('<link rel="canonical" href="https://www.cimabecco.it'+entry.path+'">')||
     !html.includes('type="module"'))
    throw Error('Climbing G1 page shell missing SEO or SPA invariant: '+entry.path);
  if(sitemap.includes('<loc>https://www.cimabecco.it'+entry.path+'</loc>')!==searchSites.has(entry.path))
    throw Error('Climbing search eligibility differs from sitemap: '+entry.path);
  checked++;
}
console.log('CLIMBING_G1_PERMALINKS_OK',checked,'real paths; parent search pages',searchSites.size);
