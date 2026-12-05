begin;
-- One application action, one transaction. Invoker is deliberate: this RPC cannot bypass
-- a revoked EXECUTE on any existing Board RPC and does not access the private schema.
create function public.cima_org_publish_board_direct(
  p_kind text,p_atlas_id text,p_expected_assignment uuid,
  p_draft_id uuid,p_expected_revision integer,p_expected_published_revision integer,
  p_expected_publication_generation integer,p_attempt_id uuid,p_post jsonb,p_sessions jsonb
) returns jsonb language plpgsql volatile security invoker set search_path='' as $$
declare
  v_id uuid := p_draft_id;
  v_prior integer := p_expected_revision;
  v_revision integer;
  v_state jsonb;
  v_generation integer;
  v_attempt uuid;
begin
  -- The first public pilot is limited server-side too. Do not let a caller
  -- expand it by bypassing the UI. Existing mutations use the existing RPCs.
  if p_post->>'post_type' is distinct from 'course' or p_draft_id is not null then
    raise exception 'only new courses may be published through this pilot' using errcode='22023';
  end if;
  if p_attempt_id is null or p_expected_publication_generation is null
     or p_expected_publication_generation not between 0 and 2147483646
     or (p_expected_published_revision is not null and p_expected_published_revision < 1)
     or (v_id is null and (v_prior is not null or p_expected_published_revision is not null
                         or p_expected_publication_generation <> 0))
     or (v_id is not null and (v_prior is null or v_prior not between 1 and 2147483646)) then
    raise exception 'invalid direct publication request' using errcode='22023';
  end if;
  -- Bind the underlying receipt to the complete caller CAS, not merely the
  -- draft revision; a replay with a different previous public revision is stale.
  v_attempt := substr(encode(sha256(convert_to(jsonb_build_array(
    p_attempt_id,p_kind,p_atlas_id,p_expected_assignment,p_draft_id,p_expected_revision,
    p_expected_published_revision,p_expected_publication_generation
  )::text,'UTF8')),'hex'),1,32)::uuid;
  if v_id is null then
    v_id := public.cima_org_save_board_draft(p_kind,p_atlas_id,p_expected_assignment,v_attempt,p_post,p_sessions);
    v_prior := 1;
  end if;
  -- Set the existing technical marker inside this transaction. It is not a review
  -- or authorization. The existing update takes the shared target/revocation lock.
  v_revision := public.cima_org_update_board_draft(p_kind,p_atlas_id,p_expected_assignment,v_id,
    v_prior,v_attempt,p_post,p_sessions,true);
  v_state := public.cima_org_board_publication_state(p_kind,p_atlas_id,p_expected_assignment,v_id);
  v_generation := (v_state->>'publication_generation')::integer;
  -- Only an identical saved attempt can reach this branch without creating a newer
  -- revision. A later edit/withdraw/reassignment does not replay a successful result.
  if (v_state->>'enabled')::boolean is true and (v_state->>'can_withdraw')::boolean is true
     and (v_state->>'published_revision')::integer = v_revision
     and v_generation = p_expected_publication_generation+1 then
    return jsonb_build_object('id',v_id,'revision',v_revision,'publication_generation',v_generation);
  end if;
  -- Any exception (including gate off, editor, stale generation, changed assignment,
  -- revoked asset or invalid sessions) rolls back BOTH the preceding save/update and
  -- its technical marker. CAS and published snapshot stay in the existing command.
  v_state := public.cima_org_set_board_publication(p_kind,p_atlas_id,p_expected_assignment,v_id,v_revision,
    p_expected_published_revision,p_expected_publication_generation,'publish');
  v_generation := (v_state->>'publication_generation')::integer;
  if (v_state->>'enabled')::boolean is distinct from true
     or (v_state->>'published_revision')::integer is distinct from v_revision
     or v_generation is distinct from p_expected_publication_generation+1 then
    raise exception 'publication could not be confirmed' using errcode='PT409';
  end if;
  return jsonb_build_object('id',v_id,'revision',v_revision,'publication_generation',v_generation);
end;
$$;
revoke all on function public.cima_org_publish_board_direct(text,text,uuid,uuid,integer,integer,integer,uuid,jsonb,jsonb)
  from public,anon,authenticated;
-- Do not enable the new command merely by installing its definition.
-- See the separately reviewed org_board_direct_open operation.
commit;
