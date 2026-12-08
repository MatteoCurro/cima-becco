#!/usr/bin/env node
// One-shot candidate-only transfer. Uses short-lived GitHub OIDC identity, not DB or Storage credentials.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const manifest=JSON.parse(readFileSync(resolve(process.argv[2]??'build/atlas-track-archive/archive-manifest.json'),'utf8'));
const baseline='df837a2e1cdaed70b12a41ab2d608b5899569ddc';
assert.equal(manifest.baseline,baseline);
assert.equal(manifest.files,manifest.entries.length);
assert(manifest.stored_bytes<150_000_000);
const endpoint='https://xdzqxliaodmpwnbyjntd.supabase.co/functions/v1/atlas-v2-candidate-transfer';
const audience='cimabecco-atlas-v2-candidate-transfer';
const tokenUrl=process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
const tokenRequest=process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
assert(tokenUrl&&tokenRequest,'GitHub OIDC is required');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let cachedToken='',expiresAt=0;
async function token(){
  if(cachedToken&&Date.now()<expiresAt)return cachedToken;
  const u=new URL(tokenUrl);u.searchParams.set('audience',audience);
  const r=await fetch(u,{headers:{Authorization:'Bearer '+tokenRequest}});
  if(!r.ok)throw Error('OIDC token request failed: '+r.status);
  const body=await r.json();assert(typeof body.value==='string');
  cachedToken=body.value;expiresAt=Date.now()+120000;return cachedToken;
}
async function send(entry){
  for(let n=0;n<4;n++){
    const response=await fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer '+await token(),'Content-Type':'application/json'},body:JSON.stringify(entry),signal:AbortSignal.timeout(100000)});
    if(response.ok)return await response.json();
    if([404,429,500,502,503,504].includes(response.status)&&n<3){await sleep((n+1)*3000);continue;}
    const reason=await response.text();
    throw Error('Transfer '+response.status+' for '+entry.source_path+': '+reason.slice(0,200));
  }
  throw Error('Transfer retry budget exhausted');
}
let done=0,bytes=0,matched=0,inserted=0;
const entries=[...manifest.entries];
// Source files are uploaded independently, with byte-exact checks on the receiver.
for(let i=0;i<entries.length;i+=4){
  const rs=await Promise.all(entries.slice(i,i+4).map(send));
  for(const r of rs){assert(r.verified===true);done++;bytes+=r.stored_bytes;matched+=r.matched;inserted+=r.inserted;}
  if(done%20===0||done===entries.length)console.log(JSON.stringify({done,total:entries.length,bytes,matched,inserted}));
}
console.log(JSON.stringify({result:'candidate_transfer_complete',done,bytes,matched,inserted,baseline}));
