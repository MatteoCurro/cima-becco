/** Revocation-sensitive Community SSR. GitHub Pages never materializes these records. */
const ID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const UUID = new RegExp('^'+ID+'$');
const DETAIL = new RegExp('^/community/tracce/('+ID+')/?$');
const SITEMAP = '/sitemap-community.xml';
const LABEL = 'Traccia community, non itinerario ufficiale';
const PATH = id => '/community/tracce/'+id+'/';
const TYPES = { hike:'Escursionismo', trail:'Trail running', ferrata:'Via ferrata' };
const PAGE = 500, MAX_PAGES = 10, MAX_POINTS = 20_000, MAX_SEGMENTS = 100;
const CACHE = {'Cache-Control':'private, no-store, max-age=0, must-revalidate','CDN-Cache-Control':'no-store','Cloudflare-CDN-Cache-Control':'no-store'};
const SECURITY = {'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
  'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'};
const escape = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = new Intl.NumberFormat('it-IT',{maximumFractionDigits:1});
const style = ':root{color:#183d2d;background:#f7f8f2;font:16px/1.5 system-ui,sans-serif}body{margin:0}header,main{max-width:70rem;margin:auto;padding:1.5rem}header{border-bottom:1px solid #cad7cc}a{color:inherit;text-underline-offset:.2em}h1{font-size:clamp(2rem,7vw,5rem);line-height:1;letter-spacing:-.06em;overflow-wrap:anywhere}p{overflow-wrap:anywhere}article{display:grid;gap:1.5rem}aside{background:#e8f0e5;padding:1rem}strong{font-weight:800}summary{cursor:pointer}dl{display:flex;flex-wrap:wrap;gap:1rem}dt{font-weight:800}dd{margin:0}svg{display:block;width:100%;height:auto;color:#a01451;background:#e8f0e5}figure{margin:0}figcaption{padding:.75rem 0}@media(min-width:850px){article{grid-template-columns:1fr 1fr}}';
function html(head,body){
  return '<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+head+'<style>'+style+'</style></head><body>'+body+'</body></html>';
}
function response(req, body, status, extra = {}) {
  return new Response(req.method==='HEAD'?null:body,{status,headers:{'Content-Type':'text/html; charset=utf-8',...CACHE,...SECURITY,...extra}});
}
function problem(req,status){
  const messages={404:['Traccia non disponibile','La traccia non è pubblica o non è più disponibile.'],
    405:['Metodo non consentito','Questa pagina è consultabile in sola lettura.'],
    503:['Community momentaneamente non disponibile','Riprova tra poco. Non viene mostrata una copia precedente.']};
  const [title,message]=messages[status];
  return response(req,html('<title>'+title+' · Cima Becco</title><meta name="robots" content="noindex, nofollow">',
    '<main><h1>'+title+'</h1><p>'+message+'</p><p><a href="/">Torna a Cima Becco</a></p></main>'),status,
    {'X-Robots-Tag':'noindex, nofollow',...(status===503?{'Retry-After':'60'}:{}),...(status===405?{Allow:'GET, HEAD'}:{})});
}
function baseConfig(env){
  const site=new URL(env.COMMUNITY_SITE_ORIGIN);
  const api=new URL(env.COMMUNITY_SUPABASE_URL);
  const key=env.COMMUNITY_SUPABASE_PUBLISHABLE_KEY;
  if(site.protocol!=='https:'||site.pathname!=='/'||site.username||site.password||site.search||site.hash||
     api.protocol!=='https:'||api.pathname!=='/'||api.port||api.username||api.password||api.search||api.hash||
     !/^[a-z0-9-]+\.supabase\.co$/.test(api.hostname)||!/^sb_publishable_[a-z\d_-]+$/i.test(key||''))
    throw Error('Invalid bounded Community projection configuration');
  return {site:site.origin,api:api.origin,key};
}
async function rpc(config, fetcher, name, args) {
  const result=await fetcher(config.api+'/rest/v1/rpc/'+name,{method:'POST',
    headers:{Accept:'application/json','Content-Type':'application/json',apikey:config.key},
    body:JSON.stringify(args),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(3500)});
  if(!result.ok)throw Error('Community projection unavailable');
  const data=await result.json();
  if(!Array.isArray(data))throw Error('Invalid Community API envelope');
  return data;
}
function rowCommon(row){
  if(!row||typeof row.id!=='string'||!UUID.test(row.id)||row.canonical_path!==PATH(row.id))throw Error('Invalid Community route');
  return row.canonical_path;
}
function geometry(segments) {
  if(!Array.isArray(segments)||segments.length<1||segments.length>MAX_SEGMENTS)throw Error('Invalid complete geometry');
  let west=Infinity,east=-Infinity,south=Infinity,north=-Infinity,n=0;
  for(const segment of segments){
    if(!Array.isArray(segment)||segment.length<2)throw Error('Invalid segment');
    for(const point of segment){
      if(!Array.isArray(point)||point.length<2||point.length>3||!Number.isFinite(point[0])||!Number.isFinite(point[1])||
         Math.abs(point[0])>180||Math.abs(point[1])>90||++n>MAX_POINTS)throw Error('Invalid point');
      const [x,y]=point;west=Math.min(west,x);north=Math.max(north,y);east=Math.max(east,x);south=Math.min(south,y);
    }
  }
  if(east===west&&north===south)throw Error('Empty geometry');
  const nx=(west+east)/2,ny=(north+south)/2;
  const cos=Math.max(.02,Math.cos(ny*Math.PI/180));
  const scale=Math.min(670/Math.max(1e-8,(east-west)*cos),340/Math.max(1e-8,north-south));
  return '<svg viewBox="0 0 720 380" role="img" aria-label="Profilo planimetrico della traccia, senza cartografia di base">'+
    segments.map(seg=>'<path fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" d="'+
      seg.map(([x,y],i)=>(i?'L':'M')+(360+(x-nx)*scale*cos).toFixed(2)+','+(190-(y-ny)*scale).toFixed(2)).join(' ')+'"/>').join('')+'</svg>';
}
function detailPage(config,row){
  const canonical=config.site+rowCommon(row);
  if(row.label!==LABEL||!Object.hasOwn(TYPES,row.category)||typeof row.title!=='string'||!row.title.trim()||row.title.length>120||
     row.license!=='CC-BY-4.0'||(row.description!=null&&(typeof row.description!=='string'||row.description.length>2000)))
    throw Error('Invalid public track metadata');
  const title=escape(row.title), description=escape(row.description||'');
  const stats=[];
  if(Number.isFinite(row.distance_m)&&row.distance_m>0)stats.push(['Distanza',fmt.format(row.distance_m/1000)+' km']);
  if(Number.isFinite(row.gain_m)&&row.gain_m>=0)stats.push(['Dislivello positivo',fmt.format(row.gain_m)+' m']);
  const help=row.category==='ferrata'
    ?'Questo GPX non documenta la sicurezza o la percorribilità della ferrata. Verifica difficoltà, attrezzatura e condizioni con fonti ufficiali.'
    :'Questa traccia non certifica l’accesso, la percorribilità o le condizioni del percorso.';
  return html('<title>'+title+' · Tracce community · Cima Becco</title><meta name="description" content="'+
    escape((row.description||LABEL).slice(0,160))+'"><link rel="canonical" href="'+escape(canonical)+'">',
    '<header><a href="'+escape(config.site+'/')+'"><strong>CIMA BECCO</strong></a></header><main><article><section>'+
    '<p><strong>'+LABEL+'</strong></p><h1>'+title+'</h1><p>'+TYPES[row.category]+'</p>'+
    (description?'<p>'+description+'</p>':'')+(stats.length?'<dl>'+stats.map(([dt,dd])=>'<div><dt>'+dt+'</dt><dd>'+dd+'</dd></div>').join('')+'</dl>':'')+
    '<aside>'+help+'</aside><p>Licenza <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a></p></section>'+
    '<figure>'+geometry(row.segments)+'<figcaption>Planimetria della traccia condivisa. Non è cartografia ufficiale.</figcaption></figure>'+
    '</article></main>');
}
function parseSharedAt(value) {
  if(typeof value!=='string')throw Error('Invalid sitemap timestamp');
  const timestamp=Date.parse(value);
  if(!Number.isFinite(timestamp))throw Error('Invalid sitemap timestamp');
  return timestamp;
}
async function sitemap(config,fetcher){
  const entries = new Map(), seenCursors = new Set();
  let cursor=null,lastTime=-Infinity;
  for(let i=0;i<MAX_PAGES;i++){
    const rows=await rpc(config,fetcher,'cima_community_sitemap',
      {p_after_shared_at:cursor?.shared_at??null,p_after_id:cursor?.id??null,p_limit:PAGE});
    if(rows.length>PAGE)throw Error('Sitemap feed exceeded requested page limit');
    for(const row of rows){
      const path=rowCommon(row), timestamp=parseSharedAt(row.shared_at);
      const next=row.shared_at+'|'+row.id;
      // Do not infer the order of six fractional digits from JS Date. Still
      // fail on regressing milliseconds, repeated exact cursors, and loops.
      if(timestamp<lastTime||seenCursors.has(next))throw Error('Invalid sitemap pagination order');
      lastTime=timestamp;seenCursors.add(next);entries.set(row.id,config.site+path);
      cursor=row;
    }
    if(rows.length<PAGE)return '<?xml version="1.0" encoding="UTF-8"?>\n'+
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+
      [...entries.values()].map(url=>'<url><loc>'+escape(url)+'</loc></url>').join('\n')+'\n</urlset>\n';
  }
  // Serve no incomplete feed: the documented deployment must shard before this threshold.
  throw Error('Community sitemap capacity exceeded');
}
export async function handleCommunityRequest(req,env,fetcher=globalThis.fetch){
  const url = new URL(req.url);
  const detail = DETAIL.exec(url.pathname);
  const isSitemap = url.pathname===SITEMAP;
  if(!detail&&!isSitemap)return problem(req,404);
  if(req.method!=='GET'&&req.method!=='HEAD')return problem(req,405);
  if(env.COMMUNITY_SEO_ENABLED!=='true')return problem(req,404);
  try{
    const config=baseConfig(env);
    if(url.origin!==config.site)return problem(req,404);
    if(isSitemap)return response(req,await sitemap(config,fetcher),200,{'Content-Type':'application/xml; charset=utf-8'});
    const id=detail[1];
    const rows=await rpc(config,fetcher,'cima_gpx_get_public_track',{p_public_id:id});
    if(!rows.length)return problem(req,404);
    if(rows.length!==1||rows[0]?.id!==id)throw Error('Invalid public detail projection');
    if(rows[0].is_indexable!==true)return problem(req,404);
    const body=detailPage(config,rows[0]);
    if(url.pathname!==PATH(id))return response(req,null,301,{Location:config.site+PATH(id)});
    return response(req,body,200);
  }catch{return problem(req,503);}
}
export default {fetch: (req,env) => handleCommunityRequest(req,env)};
