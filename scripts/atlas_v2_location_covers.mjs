import {selectEditorialCover} from '../src/lib/atlasEditorialSeed.mjs';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const kinds=new Set(['village','refuge','bivouac','summit']);

/** The same published cover may fill a missing photo in the static dossier and
 * the location index. Preserve native image metadata and gallery if present. */
export function projectLocationCovers(output,items,byPath){
 const covers={};
 for(const [path,data] of items){
  const row=byPath.get(path),cover=selectEditorialCover(data.photos);
  if(!row||!kinds.has(row.category)||row.previewImage||!cover)continue;
  const file=join(output,path.slice(1),'index.html');
  if(!existsSync(file))continue;
  let html=readFileSync(file,'utf8');
  const canonical=html.match(/<link rel="canonical" href="(https:\/\/[^"\s]+)">/u)?.[1];
  if(!canonical||new URL(canonical).pathname!==path)continue;
  const json=html.match(/<script type="application\/ld\+json">([^<]+)<\/script>/u);
  if(!json)continue;
  let graph;try{graph=JSON.parse(json[1]);}catch{continue;}
  const web=graph['@graph']?.find(n=>n['@type']==='WebPage'),entity=graph['@graph']?.find(n=>n['@id']===web?.mainEntity?.['@id']);
  if(!entity||entity.image||/<figure class="cima-seo-photo">/.test(html))continue;
  const origin=new URL(canonical).origin,url=origin+cover.url;
  if(!html.includes('<meta property="og:image" content="'+origin+'/og-image.png">'))continue;
  entity.image=[url];
  html=html.replace(json[0],()=>'<script type="application/ld+json">'+JSON.stringify(graph).replace(/</g,'\\u003c')+'</script>')
   .replace('<meta property="og:image" content="'+origin+'/og-image.png">','<meta property="og:image" content="'+escape(url)+'">')
   .replace('<meta name="twitter:image" content="'+origin+'/og-image.png">','<meta name="twitter:image" content="'+escape(url)+'">')
   .replace('</h1>',()=>'</h1><figure class="cima-seo-photo"><img src="'+escape(url)+'" alt="'+escape(row.name)+'" loading="eager"></figure>');
  writeFileSync(file,html);
  row.previewImage=url;
  covers[path]={...(row.category==='summit'?{atlasId:row.identity.id}:{}),url:cover.url,author:cover.author,license:cover.license,sourceUrl:cover.credit?.sourceUrl||origin+'/fonti-e-crediti/'};
 }
 const summitCovers=Object.fromEntries(Object.entries(covers).filter(([path,row])=>path.startsWith('/cime/')&&typeof row.atlasId==='string'&&row.license==='CC-BY-SA-3.0'&&/^https:\/\/www\.camptocamp\.org\/images\/[1-9]\d*\/[a-z]{2}\/$/.test(row.sourceUrl)));
 // Embed the tiny exact summit-only lookup in the already-fetched public
 // summit catalogue, AFTER the private delta has been built and verified.
 // The source records, G1/G2 status and baseline data remain untouched.
 const summitFile=join(output,'data/atlas/summits-v1.json');
 if(Object.keys(summitCovers).length&&!existsSync(summitFile))throw Error('Missing public summit catalogue');
 if(existsSync(summitFile)){
  const summitCatalogue=JSON.parse(readFileSync(summitFile,'utf8'));
  const bySummitPath=new Map((summitCatalogue.c2cEntities??[]).map(row=>['/cime/'+row.slug+'/',row]));
  for(const [path,cover] of Object.entries(summitCovers)){
   const row=bySummitPath.get(path);
   if(row?.id!==cover.atlasId||row?.quality?.gate!=='G1'||row.id!=='c2c:waypoint:'+row.sourceIds?.camptocamp||row.media?.length)
    throw Error('Editorial summit cover catalogue identity mismatch');
  }
  if(Object.keys(summitCovers).length){
   summitCatalogue.editorialCovers={version:1,covers:summitCovers};
   writeFileSync(summitFile,JSON.stringify(summitCatalogue)+'\n');
  }else if(Object.hasOwn(summitCatalogue,'editorialCovers')){
   delete summitCatalogue.editorialCovers;
   writeFileSync(summitFile,JSON.stringify(summitCatalogue)+'\n');
  }
 }
 writeFileSync(join(output,'data/atlas/editorial-location-covers-v1.json'),JSON.stringify({version:1,covers})+'\n');
 return Object.keys(covers).length;
}
