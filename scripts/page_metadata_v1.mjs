// Apply only to document/social metadata. URLs, canonicals, robots and body stay with callers.
const BRAND='Cima Becco';
const clean=x=>typeof x==='string'?x.replace(/<[^<>]*>/g,' ').replace(/\s+/gu,' ').trim():'';
const compare=x=>clean(x).normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('it');
const has=(text,value)=>Boolean(clean(value))&&compare(text).includes(compare(value));
const trimEnding=x=>x.replace(/[\s\p{P}]+$/u,'');
const numberIt=new Intl.NumberFormat('it-IT',{maximumFractionDigits:1});
const positive=x=>Number.isFinite(x)&&x>0;
const TYPE={
  cime:'Cima', passi:'Passo', laghi:'Lago', ferrate:'Via ferrata',
  rifugi:'Rifugio', bivacchi:'Bivacco', comuni:'Comune', borghi:'Borgo',
};
export function brandedTitle(value){
  const words=clean(value)
    .replace(/(?:\s*(?:[·|–—-]|:)\s*)?(?:hill\s*gpx|cima\s+becco)\s*$/iu,'')
    .replace(/[\s·|–—:-]+$/u,'');
  return !words||/^cima becco$/iu.test(words)?BRAND:words+' · '+BRAND;
}
export function snippet(value,max=162){
  const text=clean(value);
  if(text.length<=max)return text;
  const first=text.slice(0,max+1);
  // Don't break in the middle of an entity/word, or mistake a decimal for a sentence.
  const stops=[...first.matchAll(/[.!?](?=\s)/g)].map(m=>m.index+1);
  const last=stops.findLast(i=>i>=95&&i<=max);
  if(last)return text.slice(0,last);
  const space=first.lastIndexOf(' ',max-1);
  return trimEnding(text.slice(0,space>=55?space:max-1))+'…';
}
const descriptor=(name,type)=>{
  const existing={Cima:/\b(?:monte|pizzo|punta|vetta|piz|croda|corno|dente|sass)\b/iu,
    Passo:/\b(?:valico|forcella|colle|sella)\b/iu,'Via ferrata':/\bferrata\b/iu}[type];
  if(!type||has(name,type)||existing?.test(name))return name;
  return (type==='Comune'?'Comune di':type)+' '+name;
};
const intentNames={
  climbing:'arrampicata', lead:'arrampicata con la corda', boulder:'boulder', 'top-rope':'top rope',
  speed:'speed climbing', autobelay:'autoassicurazione', training:'allenamento',
};
function distinct(inputs){return [...new Set(inputs.map(clean).filter(Boolean))];}
function naturalList(list){return new Intl.ListFormat('it-IT',{style:'long',type:'conjunction'}).format(list);}
function prose(lead,detail) {
  return [lead,detail].map(clean).filter(Boolean).join(' ');
}
function alreadyStarts(value, label) { return compare(value).startsWith(compare(label)); }
const sentence=x=>clean(x)?trimEnding(clean(x))+'.':'';
const schemaName=s=>{
  const pool=s?.['@graph']||[s];
  for(const item of pool)if(item?.name&&item['@type']!=='BreadcrumbList'&&
    item['@type']!=='WebPage'&&item['@type']!=='CollectionPage')return clean(item.name);
  return clean(pool.find(v=>v?.name&&v['@type']==='WebPage')?.name);
};
export function buildPageMetadata({path,title,description,jsonLd,seo}){
  const route=clean(path).split('/').filter(Boolean), segment=route[0];
  const subject=clean(seo?.name)||schemaName(jsonLd);
  let name=clean(title), summary=clean(description);
  if(seo?.kind==='route'){
    const type=seo.ferrata?'Via ferrata':'Sentiero';
    const subjectLine=descriptor(subject,type);
    const gps=seo.hasGeometry?'GPX':'';
    const dkm=seo.hasGeometry&&positive(seo.distanceM)?numberIt.format(seo.distanceM/1000)+' km':'';
    const qualifier=seo.duplicateName&&dkm?(seo.loop?'anello di ':'')+dkm:'';
    name=[subjectLine,qualifier,gps].filter(Boolean).join(' · ');
    const facts=[];
    if(dkm)facts.push(dkm);
    if(seo.hasGeometry&&positive(seo.gainM))facts.push(numberIt.format(Math.round(seo.gainM))+' m di dislivello positivo stimato');
    if(gps)facts.push('mappa e traccia GPX');
    if(facts.length)summary=prose(sentence(subjectLine+': '+naturalList(facts)),summary);
    else if(!alreadyStarts(summary,subjectLine))summary=prose(sentence(subjectLine),summary);
  } else if(seo?.kind==='gym'){
    const types=distinct((seo.disciplines||[]).map(x=>intentNames[x]||''));
    const intent=types.includes('boulder')&&types.every(t=>['boulder','allenamento'].includes(t))?'palestra boulder':'palestra di arrampicata';
    name=[subject,has(subject,seo.city)?'':seo.city,has(subject,intent)?'':intent].filter(Boolean).join(' · ');
    if(!alreadyStarts(summary,subject))summary=prose(sentence(
      subject+(seo.city?' a '+seo.city:'')+(types.length?' offre '+naturalList(types)+'.':', '+intent)),summary);
  } else if(seo?.kind==='climbing'){
    const type={site:'Falesia',sector:'Settore di arrampicata',subsector:'Settore di arrampicata',route:'Via di arrampicata'}[seo.recordKind];
    name=[descriptor(subject,type),has(subject,seo.site)?'':seo.site,
      seo.recordKind==='route'&&!has(subject,seo.parent)&&!has(seo.site,seo.parent)?seo.parent:''].filter(Boolean).join(' · ');
  } else if(seo?.kind==='hut'){
    name=descriptor(subject,seo.label);
  } else if(seo?.kind==='municipality'){
    name=descriptor(subject,'Comune')+(seo.province&&!has(subject,seo.province)?' ('+seo.province+')':'');
  } else if(route.length>1&&TYPE[segment]&&subject){
    name=descriptor(subject,TYPE[segment]);
    if(!alreadyStarts(summary,subject)&&!alreadyStarts(summary,name))summary=prose(sentence(name),summary);
  }
  if(!summary&&subject)summary=sentence(subject);
  return {title:brandedTitle(name),description:snippet(summary)};
}
