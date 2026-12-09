#!/usr/bin/env node
// Run against the retained deployed editorial catalog, not an estimated count.
// The registry export is PRIVATE. Never write it under public/ or dist/.
import {readFileSync,writeFileSync} from 'node:fs';
const [baselinePath,candidatePath,registryPath,outputPath]=process.argv.slice(2);
if(!baselinePath||!candidatePath||!registryPath||!outputPath)throw Error('Usage: baseline.json candidate.json registry.json report.json');
const read=p=>JSON.parse(readFileSync(p,'utf8'));
const baseline=read(baselinePath),candidate=read(candidatePath),registry=read(registryPath);
if(!Array.isArray(baseline.rows)||!Array.isArray(candidate.rows)||!Array.isArray(registry))throw Error('Invalid inputs');
const byPath=new Map(candidate.rows.map(x=>[x.path,x]));
const dbByPath=new Map(registry.filter(x=>x.publication_state==='published').map(x=>[x.path,x]));
if(byPath.size!==candidate.rows.length||dbByPath.size!==registry.filter(x=>x.publication_state==='published').length)throw Error('Duplicate paths');
const report={schema:'cimabecco.cutover-coverage.v1',baseline:baseline.rows.length,candidate:candidate.rows.length,missingPaths:[],identityChanges:[],missingCanonical:[],unresolved:[],archives:[]};
for(const old of baseline.rows){
 const row=byPath.get(old.path);
 if(!row){report.missingPaths.push(old.path);continue;}
 if(old.identity&&(!row.identity||row.identity.kind!==old.identity.kind||row.identity.id!==old.identity.id))report.identityChanges.push(old.path);
 if(old.archive&&!row.archive&&!row.identity)report.identityChanges.push(old.path);
}
for(const row of candidate.rows){
 if(row.archive){report.archives.push(row.path);continue;}
 if(!row.identity){report.unresolved.push(row.path);continue;}
 const db=dbByPath.get(row.path);
 if(!db||db.kind!==row.identity.kind||db.atlas_id!==row.identity.id)report.missingCanonical.push(row.path);
}
report.passes=report.missingPaths.length===0&&report.identityChanges.length===0&&report.missingCanonical.length===0&&report.unresolved.length===0;
writeFileSync(outputPath,JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({baseline:report.baseline,candidate:report.candidate,missingPaths:report.missingPaths.length,identityChanges:report.identityChanges.length,missingCanonical:report.missingCanonical.length,unresolved:report.unresolved.length,archives:report.archives.length,passes:report.passes}));
if(!report.passes)process.exitCode=1;
