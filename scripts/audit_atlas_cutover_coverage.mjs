#!/usr/bin/env node
// Run against the retained deployed editorial catalog, not an estimated count.
// The registry export is PRIVATE. Never write it under public/ or dist/.
import {readFileSync,writeFileSync} from 'node:fs';
const [baselinePath,candidatePath,registryPath,outputPath,legacyEvidencePath]=process.argv.slice(2);
if(!baselinePath||!candidatePath||!registryPath||!outputPath)throw Error('Usage: baseline.json candidate.json registry.json report.json [private-legacy-source-documents.json]');
const read=p=>JSON.parse(readFileSync(p,'utf8'));
const baseline=read(baselinePath),candidate=read(candidatePath),registry=read(registryPath);
if(!Array.isArray(baseline.rows)||!Array.isArray(candidate.rows)||!Array.isArray(registry))throw Error('Invalid inputs');
const legacyEvidence=legacyEvidencePath?read(legacyEvidencePath):[];
if(!Array.isArray(legacyEvidence))throw Error('Invalid legacy evidence');
const legacyByPath=new Map(legacyEvidence.filter(r=>r.provider==='legacy-release'&&r.document_kind==='legacy_ferrata'&&r.rights?.publicationAllowed===false).map(r=>[r.rights.originalPath,r]));
const byPath=new Map(candidate.rows.map(x=>[x.path,x]));
const dbByPath=new Map(registry.filter(x=>x.publication_state==='published').map(x=>[x.path,x]));
if(byPath.size!==candidate.rows.length||dbByPath.size!==registry.filter(x=>x.publication_state==='published').length)throw Error('Duplicate paths');
const report={schema:'cimabecco.cutover-coverage.v1',baseline:baseline.rows.length,candidate:candidate.rows.length,missingPaths:[],identityChanges:[],missingCanonical:[],unresolved:[],archives:[],archiveEvidenceMissing:[],extraRegistry:[]};
for(const old of baseline.rows){
 const row=byPath.get(old.path);
 if(!row){report.missingPaths.push(old.path);continue;}
 if(old.identity&&(!row.identity||row.identity.kind!==old.identity.kind||row.identity.id!==old.identity.id))report.identityChanges.push(old.path);
 if(old.archive&&!row.archive&&!row.identity)report.identityChanges.push(old.path);
 if(!old.archive&&row.archive){
  const proof=legacyByPath.get(row.path);
  if(row.archiveReason!=='legacy_ferrata_geometry'||row.legacySourceId!==proof?.external_id||!/^supabase:\/\/atlas-tracks-private\//.test(proof?.archive_locator??'')||!/^([a-f0-9]{64})$/.test(proof?.content_sha256??'')||proof.content_sha256!==proof.rights?.archiveSha256||!/^([a-f0-9]{64})$/.test(proof.rights?.fieldReferences?.['/coordinates']?.field_sha256??''))report.archiveEvidenceMissing.push(row.path);
 }
}
for(const row of candidate.rows){
 if(row.archive){report.archives.push(row.path);continue;}
 if(!row.identity){report.unresolved.push(row.path);continue;}
 const db=dbByPath.get(row.path);
 if(!db||db.kind!==row.identity.kind||db.atlas_id!==row.identity.id)report.missingCanonical.push(row.path);
}
for(const db of dbByPath.values()){const row=byPath.get(db.path);if(row?.identity?.kind!==db.kind||row.identity.id!==db.atlas_id)report.extraRegistry.push(db.path);}
report.passes=report.archiveEvidenceMissing.length===0&&report.extraRegistry.length===0&&report.missingPaths.length===0&&report.identityChanges.length===0&&report.missingCanonical.length===0&&report.unresolved.length===0;
writeFileSync(outputPath,JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({baseline:report.baseline,candidate:report.candidate,missingPaths:report.missingPaths.length,identityChanges:report.identityChanges.length,missingCanonical:report.missingCanonical.length,unresolved:report.unresolved.length,archives:report.archives.length,archiveEvidenceMissing:report.archiveEvidenceMissing.length,extraRegistry:report.extraRegistry.length,passes:report.passes}));
if(!report.passes)process.exitCode=1;
