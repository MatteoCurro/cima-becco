#!/usr/bin/env node
// Reproducible recovery of the EXISTING published snapshot. No new public dossiers.
import {execFileSync} from 'node:child_process';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
const ref='76b6fd8f1d468e1c94fd63352e5fc26799666edd',blob='2a445313bc329b82a0eb98e0ffe6444950ab4dde',path='public/data/trekking-projects.json';
const out=process.argv[2];if(!out)throw Error('Provide a PRIVATE output directory');
if(execFileSync('git',['rev-parse',ref+':'+path],{encoding:'utf8'}).trim()!==blob)throw Error('Source blob mismatch');
const data=JSON.parse(execFileSync('git',['show',ref+':'+path],{encoding:'utf8',maxBuffer:10*1024*1024}));
const root=[],children=[];
for(const [i,t] of data.projects.entries()){
 const {documentedStages,documentedVariants,...rest}=t,id='trekking:'+t.slug;
 const external=Object.fromEntries(['documentedStages','documentedVariants'].map(k=>['/'+k,{source_pointer:'/projects/'+i+'/'+k,source_path:path,source_blob_sha:blob}]));
 root.push({id,path:'/trekking/'+t.slug+'/',name:t.title,pointer:'/projects/'+i,parent:null,payload:{...rest,recordType:'project',stageCount:documentedStages.length,variantCount:(documentedVariants??[]).length},external});
 for(const [key,items] of [['documentedStages',documentedStages],['documentedVariants',documentedVariants??[]]])for(const [j,s] of items.entries()){
 if(!/^(?:tappa|variante)-[a-z0-9-]+$/.test(s.slug)||typeof s.editorial?.description!=='string'||s.editorial.description.length<280)throw Error('Nonpublished stage');
 children.push({id:id+':'+s.slug,path:'/trekking/'+t.slug+'/'+s.slug+'/',name:s.title,pointer:'/projects/'+i+'/'+key+'/'+j,parent:id,payload:{...s,region:t.region,recordType:key==='documentedStages'?'stage':'variant',description:s.editorial.description},external:{}})
 }
}
if(root.length!==29||children.length!==1020||new Set([...root,...children].map(r=>r.path)).size!==1049)throw Error('coverage mismatch');
const sql=rows=>{
 const json=JSON.stringify(rows);if(json.includes('$trek$'))throw Error('unsafe dollar delimiter');
 return [
'begin;',
"insert into cima_atlas_v2_private.seed_runs(source_commit,state) values('"+ref+"','candidate') on conflict(source_commit) do nothing;",
'create temporary table trek_recovery_batch on commit drop as select * from jsonb_to_recordset($trek$'+json+'$trek$::jsonb) as r(id text,path text,name text,pointer text,parent text,payload jsonb,external jsonb);',
"insert into public.cima_atlas_entities(entity_id,kind,atlas_id,display_name,path,publication_state) select gen_random_uuid(),'trekking',id,name,path,'published' from trek_recovery_batch on conflict(kind,atlas_id) do nothing;",
"insert into cima_atlas_v2_private.entity_data(entity_id,run_id,source_path,source_blob_sha,source_pointer,payload,external_fields,origin) select e.entity_id,s.run_id,'"+path+"','"+blob+"',r.pointer,r.payload,r.external,'seed' from trek_recovery_batch r join public.cima_atlas_entities e on e.kind='trekking' and e.atlas_id=r.id join cima_atlas_v2_private.seed_runs s on s.source_commit='"+ref+"' on conflict(entity_id) do nothing;",
"insert into cima_cms_private.targets(kind,atlas_id) select 'trekking',id from trek_recovery_batch on conflict(kind,atlas_id) do nothing;",
"insert into cima_atlas_v2_private.entity_relations(from_entity_id,to_entity_id,relation_type,evidence) select child.entity_id,parent.entity_id,'part_of',jsonb_build_object('method','existing_published_trekking_stage','source_commit','"+ref+"','source_pointer',r.pointer) from trek_recovery_batch r join public.cima_atlas_entities child on child.kind='trekking' and child.atlas_id=r.id join public.cima_atlas_entities parent on parent.kind='trekking' and parent.atlas_id=r.parent on conflict do nothing;",
"do $$begin if exists(select 1 from trek_recovery_batch r left join public.cima_atlas_entities e on e.kind='trekking' and e.atlas_id=r.id left join cima_atlas_v2_private.entity_data d using(entity_id) where e.path is distinct from r.path or d.source_blob_sha is distinct from '"+blob+"' or d.source_pointer is distinct from r.pointer or d.payload is distinct from r.payload or d.external_fields is distinct from r.external or (r.parent is not null and not exists(select 1 from cima_atlas_v2_private.entity_relations l join public.cima_atlas_entities parent on parent.entity_id=l.to_entity_id where l.from_entity_id=e.entity_id and l.relation_type='part_of' and parent.atlas_id=r.parent and parent.kind='trekking'))) then raise exception 'trekking source collision';end if;end$$;",
'commit;',''].join('\n');
};
mkdirSync(out,{recursive:true});
writeFileSync(join(out,'00-projects.sql'),sql(root));
for(let i=0;i<children.length;i+=40)writeFileSync(join(out,String(1+i/40).padStart(2,'0')+'-stages.sql'),sql(children.slice(i,i+40)));
console.log('29 projects + 1020 stages/variants; batches are idempotent and do not overwrite existing payload or revisions');
