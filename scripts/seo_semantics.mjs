/** One document/semantic layer shared by all atlas SEO renderers.
 * Metadata reflects public facts; it must not change source data, the URL,
 * editorial eligibility or the visible application template.
 */
import {buildPageMetadata,brandedTitle,snippet} from './page_metadata_v1.mjs';
const clean=x=>typeof x==='string'?x.replace(/<[^<>]*>/g,' ').replace(/\s+/gu,' ').trim():'';
const n=x=>typeof x==='number'&&Number.isFinite(x);
const fmt=x=>new Intl.NumberFormat('it-IT',{maximumFractionDigits:1}).format(x);
const lower=x=>clean(x).toLocaleLowerCase('it');
const display=x=>{const t=clean(x);return t===t.toLocaleUpperCase('it')?t.toLocaleLowerCase('it').replace(/\b[\p{L}]/gu,c=>c.toLocaleUpperCase('it')).replace(/\bCai\b/g,'CAI'):t;};
const has=(x,y)=>Boolean(clean(y))&&lower(x).includes(lower(y));
const end=x=>clean(x).replace(/[.!?…]+$/u,'')+'.';
const safeUrl=x=>typeof x==='string'&&/^https:\/\/[^\s@"<>]+$/.test(x);
const fact=(name,value,unitText)=>value===null||value===undefined||value===''?null:{'@type':'PropertyValue',name,value,...(unitText?{unitText}:{})};
const facts=(pairs)=>pairs.map(x=>fact(...x)).filter(Boolean);
const geo=(p)=>p&&n(p.lat)&&n(p.lng)&&Math.abs(p.lat)<=90&&Math.abs(p.lng)<=180?{'@type':'GeoCoordinates',latitude:p.lat,longitude:p.lng}:undefined;
export function sourceLicense(value){
 const v=clean(value);
 if(/\bODbL\b/i.test(v))return 'https://opendatacommons.org/licenses/odbl/1-0/';
 const m=v.match(/\bCC[ -]BY(?:[ -](SA))?[ -]([34](?:\.0)?)\b/i);
 return m?'https://creativecommons.org/licenses/by'+(m[1]?'-sa':'')+'/'+m[2].replace(/^(\d)$/,'$1.0')+'/':undefined;
}
const sections={comuni:'Comuni',borghi:'Paesi e località',rifugi:'Rifugi',bivacchi:'Bivacchi',cime:'Cime',passi:'Passi',laghi:'Laghi',palestre:'Palestre', 'sezioni-cai':'Sezioni CAI',falesie:'Falesie',ferrate:'Ferrate',itinerari:'Itinerari','sci-alpinismo':'Scialpinismo','vie-alpinistiche':'Vie alpinistiche',alpinisti:'Alpinisti',trekking:'Trekking'};
function titleWith(subject,kind,territory){
 const name=has(subject,kind)?subject:[kind,subject].filter(Boolean).join(' ');
 return brandedTitle([name,territory&&!has(name,territory)?territory:''].filter(Boolean).join(' · '));
}
function contactSummary(name,s){
 const pieces=[s.city,s.address,s.phone?'tel. '+s.phone:'',s.email||''].filter(Boolean);
 return end([name,...pieces].join(' · '));
}
function roleNodes(s,url,entityId){
 const mayor=s.mayor;
 if(!mayor||!clean(mayor.name)||!safeUrl(mayor.source)||!/^https:\/\/[^/]*interno\.gov\.it(?:\/|$)/i.test(mayor.source))return [];
 const govId=url+'#amministrazione';
 const personId=url+'#sindaco-'+encodeURIComponent(clean(mayor.name).toLowerCase().replace(/\s+/g,'-'));
 const role={'@type':'OrganizationRole',roleName:'Sindaco riportato dal DAIT',member:{'@id':personId},...(/^\d{4}-\d{2}-\d{2}$/.test(mayor.start??'')?{startDate:mayor.start}:{})};
 return [{'@type':'GovernmentOrganization','@id':govId,name:'Comune di '+s.name,areaServed:{'@id':entityId},member:role,...(safeUrl(s.website)?{url:s.website}:{})},
   {'@type':'Person','@id':personId,name:mayor.name,jobTitle:'Sindaco riportato dal DAIT'}];
}

/** Keeps source-grounded properties while linking the page to its primary entity.
 * For noindex archive aliases the caller's eligibility is unchanged.
 */
export function semanticPage({path,title,description,jsonLd,seo,atlas,site}){
 const url=site+'/'+path.replace(/^\/+|\/+$/g,'')+'/',parts=path.split('/').filter(Boolean),section=parts[0],s=seo??{};
 let m=buildPageMetadata({path,title,description,jsonLd,seo}),subject=clean(s.name||atlas?.name);
 let nodes=(jsonLd?.['@graph']??(jsonLd?[jsonLd]:[])).map(x=>{const {'@context':context,...node}=x;return node;});
 let entity=nodes.find(x=>!['WebPage','CollectionPage','BreadcrumbList'].includes(x['@type']));
 let web=nodes.find(x=>['WebPage','CollectionPage'].includes(x['@type']));
 if(!subject)subject=clean(entity?.name||web?.name);
 const territory=clean(s.territory),p=s.point;
 if(parts.length>1&&['hut','settlement'].includes(s.kind)&&subject){
   const label=s.label||'Località',name=display(s.displayName||subject);
   const context=territory||clean(s.nearbyName);
   m.title=titleWith(name,label,territory|| (context?'vicino a '+context:''));
   const detail=[territory?'nel territorio di '+territory:context?'nei dintorni di '+context:'',n(s.elevation)?fmt(s.elevation)+' m di quota'+(s.estimated?' stimata':''):'',n(s.beds)&&s.beds>0?fmt(s.beds)+' posti indicati':'',s.services?.length?s.services.slice(0,2).join(' e '):'',s.relatedCount>0?s.relatedCount+(s.relatedCount===1?' sentiero collegato nella cartografia':' sentieri collegati nella cartografia'):''].filter(Boolean);
   const lead=end([has(name,label)?name:label+' '+name,...detail].join(' · '));
   m.description=snippet(lead+' '+clean(s.specificDescription||''));
 }else if(s.kind==='municipality'&&subject){
   m.title=titleWith(subject,'Comune di',s.province);
   const detail=[s.region,n(s.elevation)?'quota del centro '+fmt(s.elevation)+' m':'',s.nearbyCount>0?s.nearbyCount+' rifugi e bivacchi nei dintorni':'',s.mayor?.name?'sindaco riportato '+s.mayor.name:''].filter(Boolean);
   m.description=snippet(end(['Comune di '+subject,...detail].join(' · '))+' '+clean(s.specificDescription||description));
 }else if(s.kind==='cai'&&subject){
   const city=clean(s.city).split(/\s*-\s*\d{4,5}/)[0];
   m.title=brandedTitle([display(subject),city&&!has(subject,city)?display(city):'', 'sede e contatti'].filter(Boolean).join(' · '));
   m.description=snippet(contactSummary(subject,s)+' '+(s.board? 'Collegamenti a notizie e corsi. ':'')+clean(s.specificDescription||''));
 }else if(s.kind==='typed_route'&&subject){
   m.title=brandedTitle([subject,s.label,'GPX'].filter(Boolean).join(' · '));
   m.description=snippet(end([subject,s.label,n(s.distance)?fmt(s.distance/1000)+' km':'',n(s.gain)?fmt(s.gain)+' m di dislivello positivo':'',s.grade?'grado '+s.grade:'','traccia GPX'].filter(Boolean).join(' · ')));
 }else if(s.kind==='person'&&subject){
   m.title=brandedTitle([subject,(s.roles??[]).join(', ')].filter(Boolean).join(' · '));
   m.description=snippet(end([subject,...(s.roles??[]),s.birthPlace?'luogo di nascita '+s.birthPlace.name:''].filter(Boolean).join(' · '))+' '+clean(description));
 }else if(s.kind==='climbing'&&subject){
   if(s.recordKind==='site'){
    m.title=brandedTitle([has(subject,'falesia')?subject:'Falesia '+subject,s.routeCount?s.routeCount+' vie':''].filter(Boolean).join(' · '));
    m.description=snippet(s.specificDescription?clean(s.specificDescription):end([subject+' · falesia di arrampicata',s.routeCount?s.routeCount+' vie censite':'',s.sectorCount?s.sectorCount+' settori':'',s.gradedCount?s.gradedCount+' vie con grado documentato':'',s.lengthCount?s.lengthCount+' con lunghezza':''].filter(Boolean).join(' · ')));
   }else if(s.recordKind==='route'){
    m.description=snippet(end([subject,s.site?'falesia '+s.site:'',s.parent?'settore '+s.parent:'',s.grade?'grado '+s.grade:'',n(s.length)?fmt(s.length)+' m':'',n(s.bolts)?s.bolts+' protezioni indicate':''].filter(Boolean).join(' · ')));
   }
 }else if(section==='ferrate'&&parts.length>1&&subject&&s.grade){
  m.description=snippet(end([subject,'grado '+s.grade,n(s.distance)?fmt(s.distance/1000)+' km':'',n(s.gain)?fmt(s.gain)+' m di dislivello':''].filter(Boolean).join(' · '))+' '+clean(description));
 }
 if(clean(s.approvedDescription)){
  const excerpt=clean(s.approvedDescription);
  const prefix=subject&&!has(excerpt.slice(0,95),subject)?subject+'. ':'';
  const value=prefix+excerpt;
  const words=value.slice(0,160).match(/^.*\s(?=\S+$)/u)?.[0].trimEnd();
  m.description=value.length<=160?value:
   ((words||value.slice(0,159)).replace(/[\s,;:]+$/u,'')+'…');
 }
 // Never leave a generic duplicate WebPage where a real entity can be typed.
 if(s.kind==='climbing'&&parts.length>1){
  entity={'@type':s.recordKind==='site'?'Landform':'Place',name:subject,description:s.approvedDescription||m.description,
    ...(s.parentPath?{containedInPlace:{'@id':site+s.parentPath+'#entity'}}:{}),
    ...(s.recordKind==='site'&&geo(p)?{geo:geo(p)}:{}),
    additionalProperty:facts([['Vie censite',s.routeCount],['Settori censiti',s.sectorCount],['Vie con grado documentato',s.gradedCount],['Grado dichiarato',s.grade],['Scala dichiarata',s.gradeSystem],['Lunghezza dichiarata',s.length,'m'],['Protezioni indicate',s.bolts],['Tipo di roccia',s.rock]])};
  nodes.push(entity);
 }else if(s.kind==='person'){
  entity={'@type':'Person',name:subject,description:m.description,
   ...(s.roles?.length?{jobTitle:s.roles.join(', ')}:{}),
   ...(s.birthPlace?{birthPlace:{'@type':'Place',name:s.birthPlace.name,'@id':site+s.birthPlace.href+'#comune'}}:{}),
   ...(s.image?{image:s.image}:{}),...(s.sameAs?.length?{sameAs:s.sameAs.filter(safeUrl)}:{})};
  nodes.push(entity);
 }else if(section==='cime'&&entity?.['@type']==='Place')entity['@type']='Landform';
 else if(section==='ferrate'&&parts.length>1&&!entity&&s.kind==='ferrata'){
  entity={'@type':'Place',name:subject,description:s.approvedDescription||m.description,...(geo(p)?{geo:geo(p)}:{}),
    additionalProperty:facts([['Grado originale',s.grade],['Ruolo del punto cartografico',s.pointRole]])};nodes.push(entity);
 }
 if(entity&&parts.length>1){
  entity['@id']??=url+'#entity';
  entity.url??=url;
  entity.description??=m.description;
  if(s.kind==='gym'){
    const days={mon:'Monday',tue:'Tuesday',wed:'Wednesday',thu:'Thursday',fri:'Friday',sat:'Saturday',sun:'Sunday'};
    const hours=s.hours?.week?.flatMap(r=>r.season?[]:(r.intervals??[]).map(i=>({'@type':'OpeningHoursSpecification',dayOfWeek:'https://schema.org/'+days[r.day],opens:i.opens,closes:i.closes})))??[];
    if(hours.length)entity.openingHoursSpecification=hours;
    if(s.email)entity.email=s.email;
    if(s.prices?.options?.length&&safeUrl(s.prices.source)){
      entity.makesOffer=s.prices.options.filter(x=>['single','reduced','student','child','first-visit'].includes(x.type)).map(x=>({'@type':'Offer',name:x.label,priceCurrency:'EUR',price:(x.amountCents/100).toFixed(2),url:s.prices.source}));
      if(!entity.makesOffer.length)delete entity.makesOffer;
    }
  }
  if(s.kind==='cai'){if(s.phone)entity.telephone=s.phone;if(s.email)entity.email=s.email;}
  if(s.kind==='settlement'&&s.parent){entity.containedInPlace={'@id':site+s.parent.href+'#comune','@type':'AdministrativeArea',name:s.parent.name};}
  if(s.kind==='municipality'){const roles=roleNodes(s,url,entity['@id']);nodes.push(...roles);if(roles.length&&web)web.citation=s.mayor.source;}
  if(s.kind==='typed_route'||s.kind==='route'){
   const lic=sourceLicense(s.licence);
   if(lic)entity.license=lic;else if(s.licence)delete entity.license;
   if(s.gpxPath&&/^\/data\/[a-z0-9/_-]+\.gpx$/i.test(s.gpxPath))
    entity.encoding={'@type':'MediaObject',contentUrl:site+s.gpxPath,encodingFormat:'application/gpx+xml',...(lic?{license:lic}:{})};
  }
  if(entity['@type']==='Place'&&entity.email){delete entity.email;} // Place is not a contact/organization.
  if(Array.isArray(entity.additionalProperty)&&!entity.additionalProperty.length)delete entity.additionalProperty;
  if(!web){web={'@type':'WebPage'};nodes.unshift(web);}
  web['@id']??=url+'#webpage';web.url=url;web.name=m.title;web.description=m.description;web.inLanguage='it';
  web.mainEntity={'@id':entity['@id']};entity.mainEntityOfPage={'@id':web['@id']};
  if(!nodes.some(x=>x['@type']==='BreadcrumbList')&&sections[section]){
    nodes.push({'@type':'BreadcrumbList',itemListElement:[{'@type':'ListItem',position:1,name:'Cima Becco',item:site+'/'},{'@type':'ListItem',position:2,name:sections[section],item:site+'/'+section+'/'},{'@type':'ListItem',position:3,name:subject||entity.name,item:url}]});
  }
 }else if(web){web['@id']??=url+'#webpage';web.url=url;web.name=m.title;web.description=m.description;web.inLanguage='it';}
 return {...m,jsonLd:{'@context':'https://schema.org','@graph':nodes}};
}
