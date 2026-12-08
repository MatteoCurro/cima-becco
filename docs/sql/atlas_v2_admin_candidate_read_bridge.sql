-- Candidate read bridge; no publication, no write access to candidate data.
begin;
insert into cima_atlas_v2_private.section_registry(kind,section_key,field_path,label,position)
select k.kind,s.key,s.path,s.label,s.position
from (values ('trail'),('summit'),('refuge'),('bivouac'),('municipality'),('gym'),('cai'),('lake'),('pass'),('climbing_crag'),('climbing_sector'),('climbing_route')) k(kind)
cross join (values ('summary',array['shortSummary'],'Sommario',5),('description',array['description'],'Descrizione',10),('history',array['history'],'Storia',60)) s(key,path,label,position)
on conflict do nothing;
create or replace function cima_cms_private.atlas_v2_read_candidate(p_kind text,p_atlas_id text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_result jsonb;
begin
  if not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501'; end if;
  select jsonb_build_object(
    'entity_id',e.entity_id,'kind',e.kind,'atlas_id',e.atlas_id,'display_name',e.display_name,'path',e.path,
    'payload',d.payload,'external_fields',d.external_fields,
    'source',jsonb_build_object('path',d.source_path,'blob_sha',d.source_blob_sha,'pointer',d.source_pointer,'commit',r.source_commit,'content_md5',d.content_md5),
    'sections',coalesce((select jsonb_agg(jsonb_build_object('key',s.section_key,'path',s.field_path,'label',s.label,'position',s.position,'value',d.payload#>s.field_path) order by s.position,s.section_key,s.field_path)
      from cima_atlas_v2_private.section_registry s where s.kind=e.kind and d.payload#>s.field_path is not null),'[]'::jsonb),
    'relations',coalesce((select jsonb_agg(to_jsonb(q)) from (
      select x.entity_id,x.kind,x.atlas_id,x.display_name,x.path,l.relation_type,l.direction,l.evidence
      from (select to_entity_id as other_id,relation_type,'out' as direction,evidence from cima_atlas_v2_private.entity_relations where from_entity_id=e.entity_id
        union all select from_entity_id,relation_type,'in',evidence from cima_atlas_v2_private.entity_relations where to_entity_id=e.entity_id) l
      join public.cima_atlas_entities x on x.entity_id=l.other_id order by x.display_name,x.entity_id limit 200) q),'[]'::jsonb),
    'relation_count',(select count(*) from cima_atlas_v2_private.entity_relations l where l.from_entity_id=e.entity_id or l.to_entity_id=e.entity_id),
    'assets',coalesce((select jsonb_agg(jsonb_build_object('asset_id',a.asset_id,'role',l.role,'position',l.position,'kind',a.asset_kind,'sha256',a.sha256,'metadata',a.metadata) order by l.position,a.asset_id)
      from cima_atlas_v2_private.entity_assets l join cima_atlas_v2_private.assets a using(asset_id) where l.entity_id=e.entity_id),'[]'::jsonb),
    'published_revision',(select jsonb_build_object('id',v.id,'content',v.content) from cima_cms_private.description_publication p join cima_cms_private.revisions v on v.id=p.published_revision_id and v.kind=p.kind and v.atlas_id=p.atlas_id where p.kind=e.kind and p.atlas_id=e.atlas_id),
    'editorial_head',(select jsonb_build_object('id',v.id,'content',v.content) from cima_cms_private.entries p join cima_cms_private.revisions v on v.id=p.revision_id and v.kind=p.kind and v.atlas_id=p.atlas_id where p.kind=e.kind and p.atlas_id=e.atlas_id)
  ) into v_result
  from public.cima_atlas_entities e join cima_atlas_v2_private.entity_data d using(entity_id) join cima_atlas_v2_private.seed_runs r using(run_id)
  where e.kind=p_kind and e.atlas_id=p_atlas_id;
  return v_result;
end;
$$;
create or replace function cima_cms_private.atlas_v2_candidate_summary()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501'; end if;
  return jsonb_build_object('categories',(select jsonb_agg(to_jsonb(q) order by q.kind) from (
    select e.kind,count(*) as registered,count(d.entity_id) as seeded,
      count(*) filter(where jsonb_typeof(d.payload->'description')='string' or jsonb_typeof(d.payload#>'{editorial,ferrata}')='string') as with_description,
      count(*) filter(where exists(select 1 from cima_atlas_v2_private.entity_assets a where a.entity_id=e.entity_id)) as with_assets
    from public.cima_atlas_entities e left join cima_atlas_v2_private.entity_data d using(entity_id) group by e.kind) q),
    'relations',(select count(*) from cima_atlas_v2_private.entity_relations),
    'assets',(select count(*) from cima_atlas_v2_private.assets),
    'archive_bytes',(select coalesce(sum((metadata->>'stored_bytes')::bigint),0) from cima_atlas_v2_private.assets),
    'database_bytes',pg_database_size(current_database()));
end;
$$;
create or replace function public.cima_atlas_v2_read_candidate(p_kind text,p_atlas_id text)
returns jsonb language sql stable set search_path='' as $$select cima_cms_private.atlas_v2_read_candidate(p_kind,p_atlas_id)$$;
create or replace function public.cima_atlas_v2_candidate_summary()
returns jsonb language sql stable set search_path='' as $$select cima_cms_private.atlas_v2_candidate_summary()$$;
revoke all on function cima_cms_private.atlas_v2_read_candidate(text,text),cima_cms_private.atlas_v2_candidate_summary(),public.cima_atlas_v2_read_candidate(text,text),public.cima_atlas_v2_candidate_summary() from public,anon;
grant execute on function cima_cms_private.atlas_v2_read_candidate(text,text),cima_cms_private.atlas_v2_candidate_summary(),public.cima_atlas_v2_read_candidate(text,text),public.cima_atlas_v2_candidate_summary() to authenticated;
commit;
