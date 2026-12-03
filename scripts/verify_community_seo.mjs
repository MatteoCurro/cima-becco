import { pathToFileURL } from 'node:url';
const idRx=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const path=id=>'/community/tracce/'+id+'/';

export async function verifyCommunitySeo(origin,publicId,revokedId,fetcher=globalThis.fetch){
  const u=new URL(origin);
  if(u.protocol!=='https:'||u.origin!==origin||!idRx.test(publicId||'')||!idRx.test(revokedId||'')||publicId===revokedId)
    throw Error('Use an HTTPS origin and two different public/revoked pilot UUIDs.');
  const read=p=>fetcher(origin+p,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(9000)});
  const [detail,revoked,sitemap,atlas,home]=await Promise.all([
    read(path(publicId)),read(path(revokedId)),read('/sitemap-community.xml'),read('/sitemap-index.xml'),read('/'),
  ]);
  if(home.status!==200||atlas.status!==200)throw Error('Existing Atlas origin or sitemap is unavailable.');
  if(detail.status!==200||!detail.headers.get('content-type')?.includes('text/html')||!detail.headers.get('cache-control')?.includes('no-store')||
     detail.headers.get('x-robots-tag')?.includes('noindex'))throw Error('Anonymous public detail is not live and revocation-sensitive.');
  const html=await detail.text();
  if(!html.includes('<link rel="canonical" href="'+origin+path(publicId)+'"')||
     !html.includes('Traccia community, non itinerario ufficiale')||!html.includes('<h1>')||/<meta\s[^>]*name="robots"[^>]*noindex/i.test(html))
    throw Error('Public track is not canonical and indexable with the required label.');
  if(![404,410].includes(revoked.status)||!revoked.headers.get('cache-control')?.includes('no-store'))
    throw Error('Revoked detail is not immediately unavailable.');
  if(sitemap.status!==200||!sitemap.headers.get('content-type')?.includes('application/xml')||
     !sitemap.headers.get('cache-control')?.includes('no-store'))throw Error('Community sitemap is not live and revocation-sensitive.');
  const xml=await sitemap.text();
  if(!xml.includes('<urlset ')||!xml.includes('<loc>'+origin+path(publicId)+'</loc>')||xml.includes(path(revokedId)))
    throw Error('Community sitemap does not respect the public and revoked pilots.');
  if((await atlas.text()).includes('/community/tracce/'))throw Error('Atlas sitemap contains Community route entries.');
  return 'CIMABECCO_COMMUNITY_SEO_VERIFIED_ORIGIN='+origin;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  verifyCommunitySeo(...process.argv.slice(2,5)).then(line=>console.log(line)).catch(error=>{
    console.error(error.message);process.exitCode=1;
  });
}
