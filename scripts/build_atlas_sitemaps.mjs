/** Sitemap and crawlable catalogue derived from the existing SEO publisher.
 * No dataset imports, inferred entities, alias promotion or build-date lastmod.
 */
import {existsSync,mkdirSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs';
import {join,dirname,resolve,sep} from 'node:path';
import {searchDecision} from './seo_index_policy.mjs';

const xml=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const unescape=s=>String(s).replace(/&(?:amp|lt|gt|quot|apos|#39|#x27);/g,c=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'",'&#39;':"'",'&#x27;':"'"}[c]));
const attr=(tag,name)=>{const m=tag.match(new RegExp('\\b'+name+'\\s*=\\s*(?:"([^"]*)"|\\x27([^\\x27]*)\\x27)','i'));return m?unescape(m[1]??m[2]):null;};
const head=html=>html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1]||'';
const canonical=html=>[...head(html).matchAll(/<link\b[^>]*>/gi)].map(m=>m[0]).filter(t=>attr(t,'rel')?.toLowerCase().split(/\s+/).includes('canonical')).map(t=>attr(t,'href'));
const noindex=html=>[...head(html).matchAll(/<meta\b[^>]*>/gi)].some(m=>['robots','googlebot'].includes(attr(m[0],'name')?.toLowerCase())&&/(?:^|[\s,])(?:noindex|none)(?:$|[\s,])/i.test(attr(m[0],'content')||''));
const redirected=html=>[...head(html).matchAll(/<meta\b[^>]*>/gi)].some(m=>attr(m[0],'http-equiv')?.toLowerCase()==='refresh');
const documentTitle=html=>unescape((head(html).match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]||'').trim()).replace(/\s*[|·]\s*Cima Becco\s*$/i,'');
const labels={
  pagine:'Pagine e indici',territori:'Paesi e territori',comuni:'Comuni',borghi:'Borghi e località',
  cime:'Cime e montagne',sentieri:'Sentieri ed escursioni',ferrate:'Vie ferrate',
  rifugi:'Rifugi',bivacchi:'Bivacchi e ricoveri',falesie:'Falesie',settori:'Settori di arrampicata',
  vie:'Vie di arrampicata',trekking:'Alte Vie e trekking',tappe:'Tappe e varianti',
  laghi:'Laghi e invasi',passi:'Passi e valichi',valli:'Valli',cascate:'Cascate',
  natura:'Altri luoghi naturali',acqua:'Punti d’acqua',panorami:'Punti panoramici',
  cai:'Sezioni e sottosezioni CAI',persone:'Persone',editoriale:'Approfondimenti',
  palestre:'Palestre',catalogo:'Catalogo di navigazione',altro:'Altre schede pubbliche'
};
function category(path){
  const [a,...rest]=path.split('/').filter(Boolean);
  if(!a||!rest.length)return 'pagine';
  if(a==='trekking')return rest.length>1?'tappe':'trekking';
  if(a==='falesie')return rest.includes('vie')?'vie':rest.includes('settori')?'settori':'falesie';
  return ({route:'sentieri',sentieri:'sentieri',place:'cime',country:'territori','sezioni-cai':'cai',
    articoli:'editoriale',blog:'editoriale',poi:'natura','punti-acqua':'acqua',
    'punti-panoramici':'panorami'}[a]||(Object.hasOwn(labels,a)?a:'altro'));
}
function fileFor(dist,site,url){
  const u=new URL(url),base=new URL(site+'/');
  if(u.origin!==base.origin||u.search||u.hash||!u.pathname.startsWith(base.pathname))
    throw Error('Sitemap candidate not in canonical site: '+url);
  const local=decodeURIComponent(u.pathname.slice(base.pathname.length));
  if(local.split('/').some(s=>s==='..'||s==='.')||local.includes('\\'))throw Error('Unsafe path '+url);
  const file=resolve(dist,local,'index.html');
  if(!file.startsWith(resolve(dist)+sep))throw Error('Path outside dist '+url);
  return file;
}
function urlset(urls){return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+urls.map(u=>'<url><loc>'+xml(u)+'</loc></url>').join('\n')+'\n</urlset>\n';}
function sitemapindex(urls){return '<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+urls.map(u=>'<sitemap><loc>'+xml(u)+'</loc></sitemap>').join('\n')+'\n</sitemapindex>\n';}
const chunks=(arr,n)=>Array.from({length:Math.ceil(arr.length/n)},(_,i)=>arr.slice(i*n,(i+1)*n));
const sorted=arr=>arr.sort((a,b)=>a.url<b.url?-1:a.url>b.url?1:0);
function write(file,s){mkdirSync(dirname(file),{recursive:true});writeFileSync(file,s);}
function safeXml(file,s){if(Buffer.byteLength(s)>50*1024*1024)throw Error('XML exceeds protocol size limit: '+file);write(file,s);}
function link(u,title){return '<a href="'+xml(u)+'">'+xml(title)+'</a>';}
function catalogHtml(site,url,title,body){
  return '<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'+
    '<title>'+xml(title)+' | Cima Becco</title><meta name="description" content="'+xml(title+' – consulta le schede pubbliche dell’atlante Cima Becco.')+'">'+
    '<link rel="canonical" href="'+xml(url)+'"><link rel="icon" href="'+xml(site+'/favicon.svg')+'">'+
    '<script type="application/ld+json">'+JSON.stringify({'@context':'https://schema.org','@type':'CollectionPage',name:title,url,inLanguage:'it',isPartOf:{'@type':'WebSite',name:'Cima Becco',url:site+'/'}}).replace(/</g,'\\u003c')+'</script>'+
    '<style>body{margin:0;font:1rem/1.6 system-ui,sans-serif;background:#f7f8f2;color:#173b2b}main,header,footer{max-width:76rem;margin:auto;padding:1.5rem}header,footer{border-block-end:1px solid #c9d6c9}a{color:#174c34;text-decoration:underline;text-underline-offset:.2em}h1{font-size:clamp(2rem,6vw,4rem);line-height:1.05}li{padding:.35rem 0}ul{padding-left:1.5rem}small{display:block;color:#42614f}nav a{margin-right:1rem}.catalog-list{columns:2;column-gap:3rem}.catalog-list li{break-inside:avoid}@media(max-width:680px){.catalog-list{columns:1}}</style>'+
    '</head><body><header>'+link(site+'/','CIMA BECCO')+' · '+link(site+'/catalogo/','Catalogo')+'</header><main><h1>'+xml(title)+'</h1>'+body+'</main><footer>'+link(site+'/','Torna alla mappa e all’atlante')+' · '+link(site+'/fonti-e-crediti/','Fonti e crediti')+'</footer></body></html>';
}
export function buildAtlasSitemaps({dist,site,candidates,territorialEntries=[],shardSize=5000,directorySize=250,searchPolicy=null}){
  if(!Number.isInteger(shardSize)||shardSize<1||shardSize>50000||!Number.isInteger(directorySize)||directorySize<1)throw Error('Invalid sitemap sizing');
  site=site.replace(/\/+$/,'');const root=site+'/';
  const basePath=new URL(root).pathname;
  const excluded={noindex:0,redirect:0,duplicate:0};
  const rows=new Map();
  // The publisher's allowlist is necessary, but an overwritten alias or noindex
  // on the FINAL HTML is authoritative. Never discover arbitrary demo files.
  for(const candidate of [root,...candidates]){
    const url=candidate.endsWith('/')?candidate:candidate+'/';
    if(rows.has(url)){excluded.duplicate++;continue;}
    const file=fileFor(dist,site,url);
    if(!existsSync(file))throw Error('SEO allowlist points to missing HTML: '+url);
    const html=readFileSync(file,'utf8');
    if(noindex(html)){excluded.noindex++;continue;}
    if(redirected(html)){excluded.redirect++;continue;}
    const can=canonical(html);
    if(can.length!==1||can[0]!==url)throw Error('Canonical mismatch for '+url+': '+can.join(', '));
    const title=documentTitle(html);
    if(!title)throw Error('Missing document title for '+url);
    const path=new URL(url).pathname.slice(basePath.length);
    const main=html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1]||'';
    const links=[...main.matchAll(/<a\b[^>]*>/gi)].map(m=>attr(m[0],'href')).filter(Boolean);
    rows.set(url,{url,title,group:category(path),links});
  }
  if(!rows.has(root))throw Error('Home is not indexable');
  const groups=new Map();
  for(const row of sorted([...rows.values()])){
    if(!groups.has(row.group))groups.set(row.group,[]);
    groups.get(row.group).push(row);
  }
  // Existing HTML links are reused, NOT geography inferred from names.
  // Catalogue users see these same links; no hidden bot-only navigation.
  const inbound=new Map();let edges=0;
  for(const row of rows.values()){
    const out=new Set();
    for(const href of row.links){
      let u;try{u=new URL(href,row.url);}catch{continue;}
      if(u.hash||u.search)continue;
      const target=rows.get(u.href.endsWith('/')?u.href:u.href+'/');
      if(!target||target.url===row.url||target.group==='pagine')continue;
      out.add(target.url);
    }
    row.related=[...out].sort();edges+=out.size;
    for(const target of out){if(!inbound.has(target))inbound.set(target,[]);inbound.get(target).push(row.url);}
  }
  const orphanCount=[...rows.values()].filter(r=>r.group!=='pagine'&&!inbound.has(r.url)).length;
  // This is a real, accessible catalogue, not a second copy of entity pages.
  // Every paginated directory has a distinct subset, self canonical and links
  // to all neighbours; labels do not invent a relation or physical connection.
  rmSync(join(dist,'catalogo'),{recursive:true,force:true});
  for(const name of readdirSync(dist))if(/^sitemap-[a-z]+(?:-[a-z]+)*-\d{3,}\.xml$/.test(name))rmSync(join(dist,name),{force:true});
  const catalogRows=[], sections=[];
  const catRoot=site+'/catalogo/';
  // Explicit administrative hierarchy of G2 municipalities/localities only.
  const regionGroups=new Map(), regionByUrl=new Map();
  for(const entry of territorialEntries){
    const row=rows.get(entry.url);
    if(!row||!['comuni','borghi'].includes(row.group)||typeof entry.region!=='string')continue;
    const name=entry.region.trim();
    const slug=name.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
    if(!slug||name.length<3||regionByUrl.has(row.url))continue;
    if(!regionGroups.has(slug))regionGroups.set(slug,{name,items:[]});
    const group=regionGroups.get(slug);
    if(group.name!==name)continue; // do not silently merge conflicting names
    group.items.push({...row,province:typeof entry.province==='string'?entry.province.trim():''});
    regionByUrl.set(row.url,slug);
  }
  const eligibleRegions=[...regionGroups.entries()].filter(([,g])=>g.items.length>=3).sort((a,b)=>a[1].name.localeCompare(b[1].name,'it'));
  const publishedRegionSlugs=new Set(eligibleRegions.map(([slug])=>slug));
  const regionRoot=catRoot+'regioni/';
  const regionSections=[];
  const relationLinks=row=>{
    const related=[...new Set([...row.related,...(inbound.get(row.url)||[])])].filter(u=>rows.get(u)?.group!=='pagine').slice(0,2);
    return related.length?'<small>Collegamenti nei dossier: '+related.map(u=>link(u,rows.get(u).title)).join(' · ')+'</small>':'';
  };
  for(const [slug,region] of eligibleRegions){
    const list=region.items.slice().sort((a,b)=>a.province.localeCompare(b.province,'it')||a.title.localeCompare(b.title,'it'));
    const parts=chunks(list,directorySize), path=i=>regionRoot+slug+'/'+(i+1)+'/';
    regionSections.push('<li>'+link(path(0),region.name)+' · '+list.length+' comuni e località</li>');
    for(let i=0;i<parts.length;i++){
      const u=path(i), title=region.name+' – comuni e località ('+(i+1)+'/'+parts.length+')';
      const nav='<nav aria-label="Pagine del territorio">'+link(regionRoot,'Tutte le regioni')+
        (i?link(path(i-1),'Precedente'):'')+(i+1<parts.length?link(path(i+1),'Successiva'):'')+'</nav>';
      const content='<p>Gerarchia amministrativa documentata nel catalogo. I collegamenti dei dossier possono indicare anche luoghi vicini fuori regione, non appartenenza né accessibilità.</p>'+nav+
        '<ul class="catalog-list">'+parts[i].map(row=>'<li>'+link(row.url,row.title)+(row.province?' · '+xml(row.province):'')+relationLinks(row)+'</li>').join('')+'</ul>'+
        '<nav aria-label="Seleziona pagina">'+parts.map((_,j)=>j===i?'<strong aria-current="page">'+(j+1)+'</strong>':link(path(j),String(j+1))).join(' ')+'</nav>'+nav;
      write(fileFor(dist,site,u),catalogHtml(site,u,title,content));catalogRows.push({url:u,group:'catalogo'});
    }
  }
  if(regionSections.length){
    write(fileFor(dist,site,regionRoot),catalogHtml(site,regionRoot,'Esplora per regione','<p>Comuni e località con gerarchia amministrativa verificata; apri le schede per i collegamenti documentati con altri luoghi dell’atlante.</p><ul>'+regionSections.join('')+'</ul>'));
    catalogRows.push({url:regionRoot,group:'catalogo'});
    sections.push('<li>'+link(regionRoot,'Esplora per regione')+' · '+regionSections.length+' regioni</li>');
  }
  for(const [group,items] of [...groups.entries()].sort(([a],[b])=>a.localeCompare(b))){
    const list=items.slice().sort((a,b)=>a.title.localeCompare(b.title,'it')||a.url.localeCompare(b.url));
    const parts=chunks(list,directorySize);
    const path=i=>catRoot+group+'/'+(i+1)+'/';
    sections.push('<li>'+link(path(0),labels[group]||group)+' · '+items.length+' schede</li>');
    for(let i=0;i<parts.length;i++){
      const u=path(i), title=(labels[group]||group)+' – pagina '+(i+1)+' di '+parts.length;
      const nav='<nav aria-label="Pagine del catalogo">'+link(catRoot,'Tutte le categorie')+
        (i?link(path(i-1),'Precedente'):'')+(i+1<parts.length?link(path(i+1),'Successiva'):'')+'</nav>';
      const indexLinks=parts.map((_,j)=>j===i?'<strong aria-current="page">'+(j+1)+'</strong>':link(path(j),String(j+1))).join(' ');
      const body='<p>Voci '+(i*directorySize+1)+'–'+(i*directorySize+parts[i].length)+' di '+items.length+'. Le schede sono ordinate alfabeticamente.</p>'+nav+
        '<ul class="catalog-list">'+parts[i].map(row=>{
          const region=regionByUrl.get(row.url);
          const territory=publishedRegionSlugs.has(region)?'<small>Regione: '+link(regionRoot+region+'/1/',regionGroups.get(region).name)+'</small>':'';
          return '<li>'+link(row.url,row.title)+territory+relationLinks(row)+'</li>';
        }).join('')+'</ul><nav aria-label="Seleziona pagina">'+indexLinks+'</nav>'+nav;
      write(fileFor(dist,site,u),catalogHtml(site,u,title,body));catalogRows.push({url:u,group:'catalogo'});
    }
  }
  write(fileFor(dist,site,catRoot),catalogHtml(site,catRoot,'Catalogo completo dell’atlante',
    '<p>Consulta tutte le schede indicizzabili di Cima Becco, organizzate per tipologia. I collegamenti dei dossier distinguono le relazioni documentate dalla semplice prossimità; non certificano la percorribilità.</p><ul>'+sections.join('')+'</ul>'));
  catalogRows.push({url:catRoot,group:'catalogo'});groups.set('catalogo',catalogRows);
  // Keep the existing catalogue and all its paths exactly as rendered above.
  // Search inventory is a separate, final pass: only head metadata changes.
  // This includes late-printed C2C dossiers and their category directories.
  let finalGroups=groups,finalEntityCount=rows.size,finalCatalogCount=catalogRows.length;
  let finalEdges=edges,finalOrphans=orphanCount,policyReport=null;
  if(searchPolicy){
    const baseline=new Map([...rows.values(),...catalogRows].map(row=>[row.url,row]));
    const allPaths=new Set([...baseline.keys()].map(u=>'/'+new URL(u).pathname.slice(basePath.length)));
    for(const path of searchPolicy.decisions.keys())allPaths.add(path);
    const finalRows=new Map(),reasons={};let promoted=0,demoted=0;
    for(const path of allPaths){
      if(!path.startsWith('/')||!path.endsWith('/')||path.includes('\\'))throw Error('Invalid search decision path: '+path);
      const url=site+path,prior=baseline.get(url);
      const decision=searchDecision(path,Boolean(prior),searchPolicy);
      const file=fileFor(dist,site,url);
      if(!existsSync(file))throw Error('Search policy refers to missing public HTML: '+url);
      const html=readFileSync(file,'utf8');
      if(canonical(html).length!==1||canonical(html)[0]!==url||redirected(html))
        throw Error('Search policy attempted noncanonical or redirected page: '+url);
      if(decision.index){
        let updated=html;
        if(noindex(html)){
          // Only the exact public dossier tag emitted by page() may be lifted.
          // Unexpected tags (e.g. admin noindex,nofollow) fail closed.
          updated=html.replace(/<meta name="robots" content="noindex,follow">/,'');
          if(updated===html||noindex(updated))throw Error('Unexpected exclusion tag: '+url);
          writeFileSync(file,updated);
        }
        const main=updated.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1]||'';
        const links=[...main.matchAll(/<a\b[^>]*>/gi)].map(m=>attr(m[0],'href')).filter(Boolean);
        const first=path.split('/').filter(Boolean)[0];
        const section=({'sezioni-cai':'cai',country:'territori','sci-alpinismo':'sci-alpinismo','vie-alpinistiche':'vie-alpinistiche',itinerari:'itinerari',alpinisti:'alpinisti',news:'news',corsi:'corsi'})[first]||
          (first&&Object.hasOwn(labels,first)?first:null);
        const group=decision.group||(path!=='/'&&path.split('/').filter(Boolean).length===1&&section?section:prior?.group)||category(path);
        finalRows.set(url,{url,group,links});
        if(!prior)promoted++;
      }else if(prior){
        if(!noindex(html)){
          const updated=html.replace(/<\/head>/i,'<meta name="robots" content="noindex,follow"></head>');
          if(updated===html||!noindex(updated))throw Error('Could not exclude document: '+url);
          writeFileSync(file,updated);
        }
        demoted++;
      }
      reasons[decision.reason]=(reasons[decision.reason]||0)+1;
    }
    if(!finalRows.has(root))throw Error('Search policy excluded home');
    finalGroups=new Map();
    for(const row of sorted([...finalRows.values()])){
      if(!finalGroups.has(row.group))finalGroups.set(row.group,[]);
      finalGroups.get(row.group).push(row);
    }
    finalCatalogCount=finalGroups.get('catalogo')?.length||0;
    finalEntityCount=finalRows.size-finalCatalogCount;
    const finalInbound=new Set();
    finalEdges=0;
    for(const row of finalRows.values()){
      if(row.group==='catalogo')continue;
      const out=new Set();
      for(const href of row.links){
        let u;try{u=new URL(href,row.url);}catch{continue;}
        if(u.search||u.hash)continue;
        const target=finalRows.get(u.href.endsWith('/')?u.href:u.href+'/');
        if(!target||target.url===row.url||['pagine','catalogo'].includes(target.group))continue;
        out.add(target.url);finalInbound.add(target.url);
      }
      finalEdges+=out.size;
    }
    finalOrphans=[...finalRows.values()].filter(r=>!['pagine','catalogo'].includes(r.group)&&!finalInbound.has(r.url)).length;
    policyReport={previousTotal:baseline.size,promoted,demoted,reasons,visibleCatalogPages:catalogRows.length};
  }

  const sitemapFiles=[], all=[];
  for(const [group,items] of [...finalGroups.entries()].sort(([a],[b])=>a.localeCompare(b))){
    const urls=sorted(items.slice()).map(r=>r.url);all.push(...urls);
    for(const [i,part] of chunks(urls,shardSize).entries()){
      // Root-level shard URLs are required to cover the whole site's paths.
      const filename='sitemap-'+group+'-'+String(i+1).padStart(3,'0')+'.xml';
      safeXml(join(dist,filename),urlset(part));sitemapFiles.push(site+'/'+filename);
    }
  }
  if(new Set(all).size!==all.length||sitemapFiles.length>50000)throw Error('Duplicate URL or oversized sitemap index');
  const index=sitemapindex(sitemapFiles);
  safeXml(join(dist,'sitemap-index.xml'),index);
  // Temporary backward compatibility for existing import-workflow assertions
  // and already submitted sitemap.xml. It is not the primary discovery entry.
  const flat=all.length<=50000?urlset(all.slice().sort()):null;
  const legacyFlat=flat!==null&&Buffer.byteLength(flat)<=50*1024*1024;
  safeXml(join(dist,'sitemap.xml'),legacyFlat?flat:index);
  // Ensure all final directory pages and targets are actually represented.
  const report={schema:'cimabecco.seo-sitemap.v1',canonicalSite:site,entityAndIndexUrls:finalEntityCount,
    catalogUrls:finalCatalogCount,totalUrls:all.length,sitemapFiles:sitemapFiles.length,
    byCategory:Object.fromEntries([...finalGroups.entries()].map(([g,v])=>[g,v.length])),
    excluded,documentedLinkEdges:finalEdges,withoutIncomingDossierLinkBeforeCatalog:finalOrphans,
    ...(policyReport?{searchPolicy:policyReport}:{}),
    geographicRegions:eligibleRegions.length,territorialEntities:eligibleRegions.reduce((n,[,g])=>n+g.items.length,0),
    legacyFlat,realLastmodAvailable:false};
  write(join(dist,'data','seo-sitemap-report.json'),JSON.stringify(report,null,2)+'\n');
  console.log('SEO_SITEMAP_AUDIT',JSON.stringify(report));
  return report;
}
