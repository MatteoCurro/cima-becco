begin;
-- Requires #278. Keep the general owner withdrawal/revocation API intact.
create function cima_cms_private.withdraw_pending_private_gpx(p_submission_id uuid)
returns table(id uuid,status text,created_at timestamptz,review_reasons text[],public_id uuid)
language plpgsql security definer set search_path='' as $$
declare
  v_actor uuid := auth.uid();
  v_row cima_cms_private.gpx_contributions;
begin
  if v_actor is null then raise exception 'record owner required' using errcode='42501'; end if;
  select g.* into v_row from cima_cms_private.gpx_contributions g
    where g.id=p_submission_id and g.user_id=v_actor for update;
  if not found then raise exception 'record owner required' using errcode='42501'; end if;
  if v_row.status<>'pending' or v_row.share_requested or v_row.public_id is not null then
    raise exception 'private pending GPX required' using errcode='PT409';
  end if;
  -- Review and visibility updates use this same row lock. Reuse the canonical
  -- transition while that lock is held, without changing its other callers.
  return query select * from cima_cms_private.set_gpx_visibility(p_submission_id,false,true);
end;
$$;
create function public.cima_gpx_withdraw_pending_private(p_submission_id uuid)
returns table(id uuid,status text,created_at timestamptz,review_reasons text[],public_id uuid)
language sql security invoker set search_path='' as $$
  select * from cima_cms_private.withdraw_pending_private_gpx(p_submission_id);
$$;
revoke all on function cima_cms_private.withdraw_pending_private_gpx(uuid),
  public.cima_gpx_withdraw_pending_private(uuid) from public,anon,authenticated;
grant execute on function cima_cms_private.withdraw_pending_private_gpx(uuid),
  public.cima_gpx_withdraw_pending_private(uuid) to authenticated;
commit;
