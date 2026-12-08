// Run against the exact built artifact; no live writes.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {catalogIdentity,editorialCatalogCategory} from '../src/lib/editorialCatalogRegistry.mjs';
const input=process.argv[2]??'dist/data/atlas/editorial-catalog-v1.json';
const out=process.argv[3]??'tmp/canonical-registry';
const doc=JSON.parse(readFileSync(input,'utf8'));
if(doc.version!==1||!Array.isArray(doc.rows))throw Error('Missing canonical catalog');
const rows=[],ids=new Set(),paths=new Set(),aliases=new Set();
for(const row of doc.rows){
  if(row.archive||!row.identity)continue;
  const identity=catalogIdentity(row.category,row.identity.kind,row.identity.id,row.identity.aliases);
  if(!identity||editorialCatalogCategory(row.path)!==row.category||typeof row.name!=='string'||!row.name.trim()||row.name.length>280)throw Error('Invalid canonical row');
  const key=identity.kind+':'+identity.id;
  if(ids.has(key)||paths.has(row.path)||identity.aliases.some(x=>aliases.has(x)))throw Error('Ambiguous canonical identity');
  ids.add(key);paths.add(row.path);for(const alias of identity.aliases)aliases.add(alias);
  // Only legacy trail keys with exact equality to the verified canonical route ID.
  const legacy=identity.kind==='trail'&&/^osm-hiking-[1-9]\d*$/.test(identity.id)&&row.path==='/route/'+identity.id+'/'?identity.id:null;
  rows.push({kind:identity.kind,atlas_id:identity.id,display_name:row.name,path:row.path,aliases:identity.aliases,legacy_route:legacy});
}
if(!rows.length)throw Error('Empty canonical release projection');
mkdirSync(out,{recursive:true});
writeFileSync(join(out,'registry.json'),JSON.stringify({rows,identityAudit:doc.identityAudit},null,2));
const quote=s=>"'"+s.replaceAll("'","''")+"'";
const body=quote(JSON.stringify(rows));
writeFileSync(join(out,'seed.sql'),"begin;\ncreate temporary table cb_atlas_seed as select * from jsonb_to_recordset("+body+"::jsonb) as x(kind text,atlas_id text,display_name text,path text,aliases jsonb,legacy_route text);\n"+
"insert into public.cima_atlas_entities(kind,atlas_id,display_name,path) select kind,atlas_id,display_name,path from cb_atlas_seed on conflict(kind,atlas_id) do update set display_name=excluded.display_name,path=excluded.path;\n"+
"insert into public.cima_atlas_source_aliases(alias,entity_id) select a.alias,e.entity_id from cb_atlas_seed s join public.cima_atlas_entities e using(kind,atlas_id) cross join lateral jsonb_array_elements_text(s.aliases) a(alias) on conflict(alias) do nothing;\n"+
"do $$ begin if exists(select from cb_atlas_seed s join public.cima_atlas_entities e using(kind,atlas_id) cross join lateral jsonb_array_elements_text(s.aliases) a(alias) join public.cima_atlas_source_aliases x on x.alias=a.alias where x.entity_id<>e.entity_id) then raise exception 'Source alias belongs to another entity'; end if; end $$;\n"+
"insert into public.cima_atlas_saved_aliases(legacy_kind,legacy_slug,entity_id) select 'route',s.legacy_route,e.entity_id from cb_atlas_seed s join public.cima_atlas_entities e using(kind,atlas_id) where s.legacy_route is not null on conflict(legacy_kind,legacy_slug) do nothing;\n"+
"do $$ begin if exists(select from cb_atlas_seed s join public.cima_atlas_entities e using(kind,atlas_id) join public.cima_atlas_saved_aliases a on a.legacy_kind='route' and a.legacy_slug=s.legacy_route where a.entity_id<>e.entity_id) then raise exception 'Legacy alias belongs to another entity'; end if; end $$;\n"+
"update public.saved_items s set slug=s.slug from public.cima_atlas_saved_aliases a where s.kind=a.legacy_kind and s.slug=a.legacy_slug and s.canonical_id is null;\n"+
"select kind,count(*) as unresolved_legacy from public.saved_items where canonical_id is null group by kind;\ncommit;\n");
console.log(JSON.stringify({identified:rows.length,sourceAliases:aliases.size,legacyRoutes:rows.filter(r=>r.legacy_route).length,identityAudit:doc.identityAudit}));
