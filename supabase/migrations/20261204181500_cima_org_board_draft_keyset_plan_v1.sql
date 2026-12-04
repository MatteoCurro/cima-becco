begin;
-- Same grants and scope. Resolve the unique key before validating the cursor,
-- and keep first-page and next-page predicates separate.
create or replace function public.cima_org_list_board_drafts(
  p_kind text,p_atlas_id text,p_expected_assignment uuid,p_before_id uuid default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_assignment uuid;
  v_cursor record;
  v_rows jsonb;
begin
  v_assignment := cima_cms_private.require_board_draft_assignment(p_kind,p_atlas_id,p_expected_assignment,false);
  if p_before_id is null then
    select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'title',p.title,'post_type',p.post_type,
      'revision',p.revision,'review_ready',p.review_revision is not null)
      order by p.created_at desc,p.id desc),'[]'::jsonb) into v_rows
    from (
      select b.id,b.title,b.post_type,b.revision,b.review_revision,b.created_at
      from cima_cms_private.org_board_posts b
      where (b.kind,b.atlas_id,b.assignment_id)=(p_kind,p_atlas_id,v_assignment)
        and b.status='draft'
      order by b.created_at desc,b.id desc limit 10
    ) p;
  else
    select b.kind,b.atlas_id,b.assignment_id,b.status,b.created_at into v_cursor
    from cima_cms_private.org_board_posts b where b.id=p_before_id;
    if not found or (v_cursor.kind,v_cursor.atlas_id,v_cursor.assignment_id,v_cursor.status)
        is distinct from (p_kind,p_atlas_id,v_assignment,'draft'::text) then
      raise exception 'draft not found' using errcode='PT404';
    end if;
    select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'title',p.title,'post_type',p.post_type,
      'revision',p.revision,'review_ready',p.review_revision is not null)
      order by p.created_at desc,p.id desc),'[]'::jsonb) into v_rows
    from (
      select b.id,b.title,b.post_type,b.revision,b.review_revision,b.created_at
      from cima_cms_private.org_board_posts b
      where (b.kind,b.atlas_id,b.assignment_id)=(p_kind,p_atlas_id,v_assignment)
        and b.status='draft' and (b.created_at,b.id)<(v_cursor.created_at,p_before_id)
      order by b.created_at desc,b.id desc limit 10
    ) p;
  end if;
  return v_rows;
end;
$$;
commit;
