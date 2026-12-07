import {createHash} from 'node:crypto';
import {createGunzip} from 'node:zlib';
import {createReadStream,readFileSync,readdirSync} from 'node:fs';
import {createInterface} from 'node:readline';
import {join} from 'node:path';
import {proveCaiOsmChain} from './verify_cai_exact_chain_v1.mjs';
const [dir,file]=process.argv.slice(2);
const expected=new Map();
for (const name of readdirSync(dir).filter(x=>/^signatures-\d{2}\.json$/.test(x))){
 for(const [id,r] of Object.entries(JSON.parse(readFileSync(join(dir,name))))){
  if(expected.has(+id)||!Array.isArray(r)||r.length!==4||!/^([a-f0-9]{64})$/.test(r[3]))throw Error('Invalid CAI geometry signature');
  expected.set(+id,r);
 }
}
if(expected.size!==1077)throw Error('Incomplete source signatures');
const d=(a,b)=>{
 const r=Math.PI/180,u=(b[0]-a[0])*r,v=(b[1]-a[1])*r;
 const x=Math.sin(v/2)**2+Math.cos(a[1]*r)*Math.cos(b[1]*r)*Math.sin(u/2)**2;
 return 12742017*Math.asin(Math.sqrt(Math.min(1,x)));
};
const stream=createInterface({input:createReadStream(file).pipe(createGunzip()),crlfDelay:Infinity});
const reasons={},matches=[],checked=new Set();let exact=0;
function held(reason){reasons[reason]=(reasons[reason]??0)+1;}
for await(const line of stream){
 const o=JSON.parse(line),r=expected.get(o.id);
 if(!r)continue;
 checked.add(o.id);
 const p=proveCaiOsmChain(o.elements,o.id);
 if(!p.ok){held(p.reason);continue;}
 const edges=[],lengths=[];
 for(let i=1;i<p.coordinates.length;i++){
  const a=p.coordinates[i-1],b=p.coordinates[i],s=a.join(','),t=b.join(',');
  if(s!==t){edges.push(s<t?s+';'+t:t+';'+s);lengths.push(d(a,b));}
 }
 const hash=createHash('sha256').update(edges.sort().join('\n')).digest('hex');
 if(hash!==r[3]){held('edge-set-changed');continue;}
 exact++;
 const total=Math.round(lengths.reduce((x,y)=>x+y,0));
 if(p.coordinates.length<10){held('too-few-points');continue;}
 if(total<1000){held('short-geometry');continue;}
 if(Math.max(...lengths)>180){held('sparse-points');continue;}
 if(Math.abs(total-1000*r[2])>Math.max(350,120*r[2])){held('source-length-disagreement');continue;}
 matches.push({osmId:o.id,caiId:r[0],sourceRegion:r[1],distanceM:total});
}
console.log(JSON.stringify({expected:expected.size,checked:checked.size,exact,geometryScreened:matches.length,reasons,heldMissing:expected.size-checked.size,matches},null,2));
