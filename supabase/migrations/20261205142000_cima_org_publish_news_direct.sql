begin;
-- Requires the additive, validated News body migration. Do not silently drop formatting
-- if a deployment has not installed that prerequisite.
do $preflight$
begin
  if to_regprocedure('cima_cms_private.validate_board_body_v1(jsonb)') is null then
    raise exception 'validated news body prerequisite is missing';
  end if;
end;
$preflight$;

-- New structured News only. The existing direct Course function stays untouched.
-- Underlying Board commands retain their existing CAS, target/assignment locks and
-- publication checks. No independent table permissions or application grants.
create function public.cima_org_publish_news_direct(
  p_kind text,p_atlas_id text,p_expected_assignment uuid,p_attempt_id uuid,p_post jsonb
) returns jsonb language plpgsql volatile security invoker set search_path='' as $$
declare
  v_attempt uuid;
  v_id uuid;
  v_revision integer;
  v_state jsonb;
  v_sessions constant jsonb := '[]'::jsonb;
begin
  if p_attempt_id is null or p_post->>'post_type' is distinct from 'news'
     or jsonb_typeof(p_post->'body_v1') is distinct from 'object' then
    raise exception 'only new formatted news may be published through this command' using errcode='22023';
  end if;
  -- Separate namespace for receipts; scope retries to the exact assignment and target.
  v_attempt := substr(encode(sha256(convert_to(jsonb_build_array(
    'direct_news_v1',p_attempt_id,p_kind,p_atlas_id,p_expected_assignment
  )::text,'UTF8')),'hex'),1,32)::uuid;
  v_id := public.cima_org_save_board_draft(p_kind,p_atlas_id,p_expected_assignment,v_attempt,p_post,v_sessions);
  v_revision := public.cima_org_update_board_draft(p_kind,p_atlas_id,p_expected_assignment,v_id,
    1,v_attempt,p_post,v_sessions,true);
  v_state := public.cima_org_board_publication_state(p_kind,p_atlas_id,p_expected_assignment,v_id);
  if (v_state->>'enabled')::boolean is true and (v_state->>'can_withdraw')::boolean is true
     and (v_state->>'published_revision')::integer = v_revision
     and (v_state->>'publication_generation')::integer = 1 then
    return jsonb_build_object('id',v_id,'revision',v_revision,'publication_generation',1);
  end if;
  -- Any exception also rolls back the initial save and readiness marker.
  v_state := public.cima_org_set_board_publication(p_kind,p_atlas_id,p_expected_assignment,v_id,v_revision,
    null,0,'publish');
  if (v_state->>'enabled')::boolean is distinct from true
     or (v_state->>'published_revision')::integer is distinct from v_revision
     or (v_state->>'publication_generation')::integer is distinct from 1 then
    raise exception 'publication could not be confirmed' using errcode='PT409';
  end if;
  return jsonb_build_object('id',v_id,'revision',v_revision,'publication_generation',1);
end;
$$;
revoke all on function public.cima_org_publish_news_direct(text,text,uuid,uuid,jsonb)
  from public,anon,authenticated;
commit;
