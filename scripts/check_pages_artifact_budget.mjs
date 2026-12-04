import { spawn } from 'node:child_process';
import { lstatSync, readdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const FILE_BUDGET=900_000_000;
const TAR_LIMIT=1_000_000_000;
const FILE_WARN=850_000_000;
const TAR_WARN=950_000_000;

export function assessPagesBudget(fileBytes,tarBytes) {
  const values=tarBytes===undefined?[fileBytes]:[fileBytes,tarBytes];
  if(values.some(value=>!Number.isSafeInteger(value)||value<0)) throw new Error('Invalid Pages measurements');
  if(fileBytes>FILE_BUDGET) return {state:'fail',reason:'uncompressed file content exceeds 900,000,000 bytes'};
  if(tarBytes!==undefined&&tarBytes>=TAR_LIMIT) return {state:'fail',reason:'uncompressed TAR must be smaller than 1,000,000,000 bytes'};
  if(fileBytes>=FILE_WARN||(tarBytes!==undefined&&tarBytes>=TAR_WARN)) return {state:'warn',reason:'approaching the uncompressed Pages budget'};
  return {state:'pass'};
}

export function measurePageFiles(root) {
  let files=0,bytes=0;
  function walk(dir) {
    for(const entry of readdirSync(dir,{withFileTypes:true})){
      if(entry.name==='.git'||entry.name==='.github') continue; // Same excludes as upload-pages-artifact.
      const path=join(dir,entry.name);
      if(entry.isDirectory()) walk(path);
      else if(entry.isFile()){
        const {size,nlink}=lstatSync(path);
        if(nlink>1)throw new Error('Unexpected hard link in Pages output: '+path);
        files+=1;bytes+=size;
      }else throw new Error('Unexpected non-regular file in Pages output: '+path);
    }
  }
  walk(root);
  if(!files)throw new Error('Pages output is empty');
  return {files,bytes};
}

/** Mirrors the upload action's GNU tar flags. Counts bytes without saving an archive. */
export async function measurePageTar(root) {
  const child=spawn('tar',['--dereference','--hard-dereference','--directory',root,'--exclude=.git','--exclude=.github','-cf','-','.'],{
    stdio:['ignore','pipe','pipe'],
  });
  const result=new Promise((ok,fail)=>{
    child.once('error',fail);
    child.once('close',code=>ok(code));
  });
  let bytes=0,diagnostic='';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data',chunk=>{ diagnostic=(diagnostic+chunk).slice(-2000); });
  await Promise.all([(async()=>{ for await(const chunk of child.stdout)bytes+=chunk.length; })(),
    result.then(code=>{if(code!==0)throw new Error('Unable to count Pages TAR bytes: '+(diagnostic.trim()||'tar exit '+code));})]);
  return bytes;
}

async function main() {
  const root=resolve(process.argv[2]||'dist');
  const {files,bytes}=measurePageFiles(root);
  console.log(`Pages budget: ${files} regular files, ${bytes} content bytes`);
  if(assessPagesBudget(bytes).state==='fail') throw new Error(assessPagesBudget(bytes).reason);
  const tarBytes=await measurePageTar(root);
  console.log(`Pages budget: ${tarBytes} streamed, uncompressed TAR bytes`);
  const decision=assessPagesBudget(bytes,tarBytes);
  if(decision.state==='fail')throw new Error(decision.reason);
  if(decision.state==='warn')console.warn('::warning::Pages '+decision.reason);
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url) main().catch(error=>{
  console.error('::error::Pages artifact blocked: '+error.message);process.exitCode=1;
});
