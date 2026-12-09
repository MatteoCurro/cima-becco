#!/usr/bin/env node
// Existing public settlement coverage only. No new public dossiers or geometry.
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {writeFileSync} from 'node:fs';
const ref='76b6fd8f1d468e1c94fd63352e5fc26799666edd';
const sources=[['public/data/alpine-places.json','cfb856fc008d6bd182e38471b285e26b7de29c35'],['public/data/atlas/settlements-v1.json','79316c22a402c527ab64ece9fd09e33a3bf3e622']];
const read=([path,sha])=>{if(execFileSync('git',['rev-parse',ref+':'+path],{encoding:'utf8'}).trim()!==sha)throw Error('Source changed');return JSON.parse(execFileSync('git',['show',ref+':'+path],{encoding:'utf8',maxBuffer:10*1024*1024}));};
const places=read(sources[0]).places,entities=read(sources[1]).entities;
const eligible=entities.filter(x=>x.kind==='settlement'&&x.quality?.gate==='G2'&&x.quality?.seoIndexable&&Number.isFinite(x.geo?.point?.lat)&&Number.isFinite(x.geo?.point?.lng)&&x.sourceIds?.wikidata&&x.slug&&x.name&&x.description?.trim().length>=120&&x.media?.some(m=>m.kind==='photo'&&m.subjectVerified&&m.reuseAllowed&&m.url?.startsWith('https://')&&m.sourceUrl?.startsWith('https://')&&m.licence&&m.author));
const osm=new Set(eligible.map(x=>x.sourceIds.osm).filter(Boolean)),qid=new Set(eligible.map(x=>x.sourceIds.wikidata));
const base=places.filter(x=>x.kind==='borgo'&&!osm.has(x.osmUrl?.replace('https://www.openstreetmap.org/',''))&&!qid.has(x.wikidata));
const extra=eligible.filter(x=>!base.some(y=>y.slug===x.slug));
const rows=[...base.map(x=>({id:'osm:'+x.osmUrl.split('openstreetmap.org/')[1].replace('/',':'),path:'/borghi/'+encodeURIComponent(x.slug)+'/',name:x.name,aliases:['osm:'+x.osmUrl.split('openstreetmap.org/')[1]],source:sources[0][0],blob:sources[0][1],pointer:'/places/'+places.indexOf(x),payload:x})),...extra.map(x=>({id:x.id,path:'/borghi/'+encodeURIComponent(x.slug)+'/',name:x.name,aliases:[...(x.sourceIds.osm?['osm:'+x.sourceIds.osm]:[]),...(x.sourceIds.wikidataVerifiedBy&&x.sourceIds.wikidata?['wikidata:'+x.sourceIds.wikidata]:[])],source:sources[1][0],blob:sources[1][1],pointer:'/entities/'+entities.indexOf(x),payload:x}))];
const digest='c571e1372b2aff166f6c1088234e7e5264208e30f9a7b075761ca05fa945b585';
if(rows.length!==1857||createHash('sha256').update(rows.map(r=>r.id+'\t'+r.path).sort().join('\n')).digest('hex')!==digest)throw Error('Deployed evidence mismatch');
const json=JSON.stringify(rows);
if(json.includes('$recovery$'))throw Error('Unsafe SQL delimiter');
const sql=[
'begin;',
"create temporary table settlement_recovery on commit drop as select * from jsonb_to_recordset($recovery$"+json+"$recovery$::jsonb) as r(id text,path text,name text,aliases jsonb,source text,blob text,pointer text,payload jsonb);",
"do $$begin if (select count(*) from settlement_recovery)<>1857 or (select encode(sha256(convert_to(string_agg(id||chr(9)||path,chr(10) order by (id||chr(9)||path) collate \"C\"),'UTF8')),'hex') from settlement_recovery)<>'"+digest+"' then raise exception 'coverage mismatch';end if; if exists(select 1 from settlement_recovery r join public.cima_atlas_entities e on e.path=r.path or (e.kind='settlement' and e.atlas_id=r.id) where e.kind<>'settlement' or e.atlas_id<>r.id or e.path<>r.path or e.publication_state<>'published') or exists(select 1 from settlement_recovery r cross join lateral jsonb_array_elements_text(r.aliases) a(alias) join public.cima_atlas_source_aliases b using(alias) join public.cima_atlas_entities e on e.entity_id=b.entity_id where e.kind<>'settlement' or e.atlas_id<>r.id) then raise exception 'identity or alias collision';end if;end$$;",
"insert into cima_atlas_v2_private.seed_runs(source_commit,state) values('"+ref+"','candidate') on conflict(source_commit) do nothing;",
"insert into public.cima_atlas_entities(kind,atlas_id,display_name,path,publication_state) select 'settlement',id,name,path,'published' from settlement_recovery on conflict(kind,atlas_id) do nothing;",
"insert into cima_atlas_v2_private.entity_data(entity_id,run_id,source_path,source_blob_sha,source_pointer,payload,external_fields,origin) select e.entity_id,s.run_id,r.source,r.blob,r.pointer,r.payload,'{}'::jsonb,'seed' from settlement_recovery r join public.cima_atlas_entities e on e.kind='settlement' and e.atlas_id=r.id join cima_atlas_v2_private.seed_runs s on s.source_commit='"+ref+"' on conflict(entity_id) do nothing;",
"insert into public.cima_atlas_source_aliases(alias,entity_id) select a.alias,e.entity_id from settlement_recovery r cross join lateral jsonb_array_elements_text(r.aliases) a(alias) join public.cima_atlas_entities e on e.kind='settlement' and e.atlas_id=r.id on conflict(alias) do nothing;",
"insert into cima_cms_private.targets(kind,atlas_id) select 'settlement',id from settlement_recovery on conflict(kind,atlas_id) do nothing;",
"do $$begin if exists(select 1 from settlement_recovery r left join public.cima_atlas_entities e on e.kind='settlement' and e.atlas_id=r.id left join cima_atlas_v2_private.entity_data d using(entity_id) left join cima_cms_private.targets t on t.kind='settlement' and t.atlas_id=r.id where e.path is distinct from r.path or d.source_blob_sha is distinct from r.blob or d.source_pointer is distinct from r.pointer or d.payload is distinct from r.payload or t.active is distinct from true) or exists(select 1 from settlement_recovery r cross join lateral jsonb_array_elements_text(r.aliases) a(alias) left join public.cima_atlas_source_aliases b using(alias) left join public.cima_atlas_entities e on e.entity_id=b.entity_id where e.kind is distinct from 'settlement' or e.atlas_id is distinct from r.id) then raise exception 'recovery validation failed';end if;end$$;",
'commit;',''].join('\n');
if(!process.argv[2])throw Error('Provide private SQL output path');
writeFileSync(process.argv[2],sql);console.log('1857 deployed settlements, 1889 aliases, exact source payload; no updates or deletions');
