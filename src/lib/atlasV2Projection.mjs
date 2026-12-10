/** Shared typed editorial overlay: identical behavior in browser and publisher. */
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const forbidden=new Set(['__proto__','prototype','constructor']);
function safePath(path){
 if(!Array.isArray(path)||path.length===0||path.some(k=>typeof k!=='string'||!k||forbidden.has(k)))throw Error('Unsafe projection path');
 return path;
}
function setObjectPath(root,path,value){
 safePath(path);let node=root;
 for(const key of path.slice(0,-1)){
  if(!object(node))throw Error('Not an object path');
  if(!Object.hasOwn(node,key))node[key]={};
  if(!object(node[key]))throw Error('Cannot replace existing parent value');
  node=node[key];
 }
 if(!object(node))throw Error('Not an object path');
 node[path.at(-1)]=structuredClone(value);
}
// A CMS assertion is not a CAI/OSM assertion. Retain descriptive metadata,
 // not evidence, confidence or timestamps belonging to the previous value.
export const EDITORIAL_FACT_SOURCE='cimabecco:editorial';
export function editorialFact(fact,label){
 const {value,unit,group}=fact;
 return {value,...(label||fact.label?{label:label||fact.label}:{}),...(unit?{unit}:{}),...(group?{group}:{}),sourceId:EDITORIAL_FACT_SOURCE,method:'reported'};
}
const immutableRoot=new Set(['id','slug','canonicalId','kind','sourceIds','sourceUrl','licence','license','coordinates','segments','geometry','track','gpx','elevationProfile','quality','publicationAllowed','seoIndexable','routingAllowed','passability']);
export function applyRevisionFields(record,specs,fields){
 if(!object(record)||!object(fields)||!Array.isArray(specs))throw Error('Invalid revision projection');
 const output=structuredClone(record),byKey=new Map(specs.map(s=>[s.field_key,s]));
 if(byKey.size!==specs.length)throw Error('Duplicate registry key');
 const written=new Set();
 for(const [key,value] of Object.entries(fields)){
  const spec=byKey.get(key);
  if(!spec)throw Error('Unmapped revision field: '+key);
  const path=safePath(spec.path??spec.field_path);
  if(immutableRoot.has(path[0])||path.some(k=>immutableRoot.has(k)))throw Error('Immutable publication field: '+key);
  const p=JSON.stringify(path);if(written.has(p))throw Error('Ambiguous revision field: '+key);written.add(p);
  const type=spec.value_type,expected=type==='text'?'string':type;
  if(value!==null&&(typeof value!==expected||(type==='number'&&!Number.isFinite(value))))throw Error('Invalid revision type: '+key);
  if(value!==null&&type==='number'&&((spec.min_value!=null&&value<spec.min_value)||(spec.max_value!=null&&value>spec.max_value)))throw Error('Invalid revision range: '+key);
  if(typeof value==='string'&&spec.max_length!=null&&value.length>spec.max_length)throw Error('Invalid revision length: '+key);
  if(path.length===3&&path[0]==='facts'&&path[2]==='value'){
   const previous=output.facts?.[path[1]];
   if(value!==null&&(previous?.value!==value||!(previous?.sourceId||previous?.sourceUrl))){
    setObjectPath(output,path.slice(0,2),editorialFact({...previous,value},spec.label));
   }else setObjectPath(output,path,value);
  }else setObjectPath(output,path,value);
 }
 return output;
}

