/**
 * CAI contact projection for approved publication requests only.
 * The pinned source record is never mutated. An exact registry observation
 * may fill a missing contact; an explicit approved CMS override remains
 * editorial and never borrows the registry's source identity.
 */
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const keys={contact_phone:'telefono',contact_email:'email',website_url:'website'};
const sourceId='cimabecco:editorial';
const identity=/^org:cai:(sezione|sottosezione):([0-9]{4,15})$/;
const sha=/^[a-f0-9]{64}$/;
export function isApprovedCaiContact(c,organizationId){
 return c?.sourceId===sourceId&&c?.method==='approved_cms_revision'&&
   c?.scopeId===organizationId&&identity.test(organizationId??'');
}
function clean(field,value){
 if(typeof value!=='string')throw Error('CAI contact must be a string');
 const v=value.trim();
 if(field==='contact_phone'){
  const digits=v.replace(/\D/g,'');
  if(v.length>40||!/^[+0-9(). -]{5,40}$/.test(v)||digits.length<6||
    new Set(digits).size<3)throw Error('Invalid CAI phone');
 }else if(field==='contact_email'){
  if(v.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))throw Error('Invalid CAI email');
 }else if(field==='website_url'){
  let u;try{u=new URL(v);}catch{throw Error('Invalid CAI website');}
  if(v.length>1000||u.protocol!=='https:'||u.username||u.password||!u.hostname.includes('.')||
    /[\s\\]/.test(v))throw Error('Invalid CAI website');
 }else throw Error('Unsupported CAI contact field');
 return v;
}
function same(field,a,b){
 if(typeof a!=='string'||typeof b!=='string')return false;
 if(field==='contact_phone')return a.replace(/\D/g,'')===b.replace(/\D/g,'');
 if(field==='contact_email')return a.trim().toLowerCase()===b.trim().toLowerCase();
 try{return new URL(a).href===new URL(b).href;}catch{return a===b;}
}
function officialUrl(type,code){
 return 'https://www.cai.it/wp-content/themes/yecthemes/customFunctions/responseWebServiceCAI.php?codice='+code+'&tipo='+type;
}
function exactEvidence(list,org,id){
 if(!Array.isArray(list))throw Error('Invalid CAI registry evidence snapshot');
 const url=officialUrl(id[1],id[2]);
 return list.map(doc=>{
  if(!object(doc)||doc.provider!=='cai'||doc.document_kind!=='section_contact_registry'||
    doc.external_id!==org||doc.source_url!==url||!sha.test(doc.content_sha256??'')||
    doc.method!=='cai_registry_contact_refresh_v1'||!object(doc.values)||
    typeof doc.retrieved_at!=='string'||!Number.isFinite(Date.parse(doc.retrieved_at)))
   throw Error('CAI registry evidence identity mismatch');
  const values={};
  for(const [field,value] of Object.entries(doc.values)){
   if(!Object.hasOwn(keys,field))throw Error('Unexpected CAI evidence field');
   values[field]=clean(field,value);
  }
  return {...doc,values};
 }).sort((a,b)=>Date.parse(b.retrieved_at)-Date.parse(a.retrieved_at)||a.content_sha256.localeCompare(b.content_sha256));
}
export function projectCaiContacts(record,atlasId,approvedContent={},evidence=[]){
 const id=identity.exec(atlasId??'');
 if(!object(record)||record.kind!=='organization'||record.organizationId!==atlasId||!id||
    record.sourceIds?.cai?.tipo!==id[1]||record.sourceIds?.cai?.codice!==id[2]||
    !object(approvedContent))throw Error('CAI contact projection target mismatch');
 const docs=exactEvidence(evidence,atlasId,id);
 const output=structuredClone(record);
 for(const [field,type] of Object.entries(keys)){
  // Null/omitted values reset to the original source, not a destructive clear.
  if(!Object.hasOwn(approvedContent,field)||approvedContent[field]===null)continue;
  const value=clean(field,approvedContent[field]);
  const proof=docs.find(doc=>Object.hasOwn(doc.values,field)&&same(field,doc.values[field],value));
  const editorial={sourceId,method:'approved_cms_revision',scopeId:atlasId};
  const provenance=proof?{sourceId:'cai:'+id[1]+':'+id[2],sourceUrl:proof.source_url,checkedAt:proof.retrieved_at}:editorial;
  if(type==='website'){
   const prior=output.websites??[];
   if(!Array.isArray(prior))throw Error('Invalid CAI websites');
   const verified=output.verifiedHomepage?.url;
   if(prior.some(w=>same(field,w?.url,value))||same(field,verified,value))continue;
   if(proof&&(prior.length||verified))throw Error('Official refresh cannot replace an existing CAI website');
   // A manager's explicit different URL supersedes the old public homepage.
   // The original source stays intact in the immutable baseline/evidence.
   output.websites=[{url:value,...provenance}];
   if(verified&&!same(field,verified,value))delete output.verifiedHomepage;
   continue;
  }
  const contacts=output.contacts??[];
  if(!Array.isArray(contacts))throw Error('Invalid CAI contacts');
  const existing=contacts.filter(c=>c?.type===type);
  if(existing.some(c=>same(field,c.value,value)))continue;
  if(proof&&existing.length)throw Error('Official refresh cannot replace an existing CAI contact');
  output.contacts=[...contacts.filter(c=>c?.type!==type),{type,value,...provenance}];
 }
 return output;
}
