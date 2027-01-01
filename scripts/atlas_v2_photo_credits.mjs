/** Central register projection for bytes that actually reached the disposable
 * editorial release output. Never consume approval manifests or pending rows. */
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {c2cSourceInfo} from '../supabase/functions/atlas-v2-private-queue-worker/commons_photo_contract.mjs';
const licenseUrls={'CC0-1.0':'https://creativecommons.org/publicdomain/zero/1.0/','CC-BY-4.0':'https://creativecommons.org/licenses/by/4.0/','CC-BY-SA-4.0':'https://creativecommons.org/licenses/by-sa/4.0/','CC-BY-2.5':'https://creativecommons.org/licenses/by/2.5/','CC-BY-3.0':'https://creativecommons.org/licenses/by/3.0/','CC-BY-SA-2.0':'https://creativecommons.org/licenses/by-sa/2.0/','CC-BY-SA-3.0':'https://creativecommons.org/licenses/by-sa/3.0/'};
const publicDomainAuthor={"https://commons.wikimedia.org/wiki/File:Blick_%C3%BCber_Meran_nach_Nordwesten.jpg":{"author":"Noclador","sha256":"1a2204fcc84fc4d8c8ae2bbd4cbac0e6a31e53d17e310721d5fbf8b96b92f67c"},"https://commons.wikimedia.org/wiki/File:Ruffr%C3%A8-Mendola1.jpg":{"author":"Gio 2000","sha256":"2065b73e04758bad06cc02ac090489ce1c3e03c1cf4d953cd7644e685f7ab80a"}};
const exactEvidenceLicenses=new Set(['PD-AUTHOR','CC-BY-2.5','CC-BY-3.0','CC-BY-SA-2.0','CC-BY-SA-3.0']);
const safePath=p=>typeof p==='string'&&/^\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)+\/$/.test(p);
const photoUrl=p=>typeof p==='string'&&/^\/media\/atlas-editorial\/[a-f0-9]{64}\.(jpg|png|webp)$/.test(p);
const commonsSource=p=>typeof p==='string'&&/^https:\/\/commons\.wikimedia\.org\/wiki\/File:[^\s@<>]+$/.test(p);
const string=(s,n)=>typeof s==='string'&&s.trim()&&s.length<=n?s.trim():null;
const kinds={settlement:'borgo',refuge:'rifugio',bivouac:'bivacco',cai:'cai_organization',gym:'gym',lake:'natural_lake',pass:'natural_pass'};
export function editorialPhotoCredit(entity,photo,mediaUrl){
 if(!safePath(entity.path)||!photoUrl(mediaUrl)||!string(photo.author,200)||!['own-authorized','PD-AUTHOR',...Object.keys(licenseUrls)].includes(photo.license))throw Error('Invalid public photo attribution');
 const structured=photo.credit;
 if(exactEvidenceLicenses.has(photo.license)&&!structured)throw Error('Missing original licence evidence');
 let attributionUrl=null,sourceUrl=null,licenceUrl=licenseUrls[photo.license]??null,title=null,changes=null;
 // Old approved CMS photos may not have an original source field. Do not invent
 // URLs or relabel their rights; explicitly identify their exact published file.
 if(structured!==undefined){
  if(photo.license==='PD-AUTHOR'){
   const exact=structured&&Object.hasOwn(publicDomainAuthor,structured.source_url)&&publicDomainAuthor[structured.source_url];
   if(exact&&photo.author===exact.author&&photo.sha256===exact.sha256&&structured.license_url===structured.source_url)licenceUrl=structured.source_url;
  }
  const c2c=structured&&entity.kind==='summit'&&photo.license==='CC-BY-SA-3.0'&&c2cSourceInfo(structured.source_url);
  if(!structured||(!commonsSource(structured.source_url)&&!c2c)||!licenceUrl||
   typeof structured.license_url!=='string'||structured.license_url.replace(/\/$/,'')!==licenceUrl.replace(/\/$/,'')||
   !string(structured.original_name,255)||
   !(structured.changes===null||structured.changes===undefined||string(structured.changes,300)))throw Error('Invalid structured Commons photo attribution');
  attributionUrl=c2c?c2c.historyUrl:null;
  sourceUrl=structured.source_url;title=structured.original_name.trim();changes=structured.changes??null;
 }
 return {kind:kinds[entity.kind]??entity.kind,slug:entity.path.split('/').filter(Boolean).at(-1),
  name:String(entity.name).slice(0,180),entityUrl:entity.path,sourceUrl,author:photo.author.trim(),
  licence:photo.license,licenceUrl,mediaUrl,photoTitle:title??'Foto editoriale',changes,
  ...(attributionUrl?{attributionUrl}:{}),editorialPhoto:true};
}
export function mergeEditorialPhotoCredits(base,entries){
 if(base?.schemaVersion!=='1.0'||!Array.isArray(base.photoCredits)||!Array.isArray(base.textCredits)||!base.counts)throw Error('Invalid base central credits');
 const records=base.photoCredits.filter(p=>p.editorialPhoto!==true);
 const byKey=new Map();
 for(const p of entries){
  if(p.editorialPhoto!==true||!safePath(p.entityUrl)||!photoUrl(p.mediaUrl))throw Error('Invalid editorial credit');
  const key=p.entityUrl+'|'+p.mediaUrl,prev=byKey.get(key);
  if(prev&&JSON.stringify(prev)!==JSON.stringify(p))throw Error('Conflicting approved photo attribution');
  byKey.set(key,p);
 }
 // Existing import rows are unrelated to editorial storage. Avoid duplicate
 // attribution when a future base generator already includes the exact file.
 const added=[...byKey.values()];
 const keys=new Set(added.map(p=>p.entityUrl+'|'+p.mediaUrl));
 const photoCredits=[...records.filter(p=>!keys.has(p.entityUrl+'|'+p.mediaUrl)),...added].sort((a,b)=>a.kind.localeCompare(b.kind)||a.name.localeCompare(b.name,'it')||(a.sourceUrl??'').localeCompare(b.sourceUrl??'')||(a.mediaUrl??'').localeCompare(b.mediaUrl??''));
 const counts={...base.counts,total:photoCredits.length,byType:Object.fromEntries([...new Set(photoCredits.map(x=>x.kind))].sort().map(k=>[k,photoCredits.filter(x=>x.kind===k).length]))};
 return {...base,photoCredits,counts};
}
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function staticEditorialCredits(html,manifest){
 const marker='<!-- cb-editorial-photo-credits -->';
 const pattern=/<span data-editorial-credit-total>[^<]*<\/span>/g;
 if(!html.includes(marker)||[...html.matchAll(pattern)].length!==1)throw Error('Missing central photo credits page marker');
 const entries=manifest.photoCredits.filter(p=>p.editorialPhoto===true);
 const block=entries.length?'<section aria-label="Attribuzioni delle foto editoriali"><h3>Foto editoriali</h3><ul>'+entries.map(p=>
  '<li><a href="'+escape(p.entityUrl)+'">'+escape(p.name)+'</a> · '+escape(p.photoTitle)+' · '+escape(p.author)+' · '+
  (p.licenceUrl?'<a href="'+escape(p.licenceUrl)+'">'+escape(p.licence)+'</a>':escape(p.licence))+
  (p.changes?' · '+escape(p.changes):'')+' · <a href="'+escape(p.mediaUrl)+'">Foto pubblicata</a>'+
  (p.sourceUrl?' · <a href="'+escape(p.sourceUrl)+'">Originale</a>':' · Fonte originale non registrata')+(p.attributionUrl?' · <a href="'+escape(p.attributionUrl)+'">Cronologia attribuzione</a>':'')+'</li>').join('')+'</ul></section>':'';
 return html.replace(pattern,'<span data-editorial-credit-total>'+manifest.counts.total.toLocaleString('it-IT')+'</span>').replace(marker,()=>block);
}
export function writeEditorialPhotoCredits(output,entries){
 const manifestPath=join(output,'data/atlas/credits-v1.json'),pagePath=join(output,'fonti-e-crediti/index.html');
 if(!existsSync(manifestPath)||!existsSync(pagePath))throw Error('Central credits output missing');
 // Verify all exact public photo paths were materialized before disclosing attribution.
 for(const p of entries)if(!photoUrl(p.mediaUrl)||!existsSync(join(output,p.mediaUrl.slice(1))))throw Error('Editorial photo not materialized');
 const manifest=mergeEditorialPhotoCredits(JSON.parse(readFileSync(manifestPath,'utf8')),entries);
 const html=staticEditorialCredits(readFileSync(pagePath,'utf8'),manifest);
 // Both are validated before either write; the release build is disposable.
 writeFileSync(manifestPath,JSON.stringify(manifest));writeFileSync(pagePath,html);
 return manifest.photoCredits.filter(p=>p.editorialPhoto===true).length;
}
