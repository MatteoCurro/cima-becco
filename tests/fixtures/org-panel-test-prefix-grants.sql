grant usage on schema cima_org_private to authenticated;
grant select on public.cima_org_targets to anon,authenticated;
grant select on public.cima_org_claims,public.cima_org_assignments,public.cima_admins to authenticated;
grant execute on function cima_org_private.is_admin(), cima_org_private.can_edit(text,text),
  cima_org_private.request_claim(text,text,text),cima_org_private.review_claim(uuid,text,text,text),
  cima_org_private.assign(text,text,uuid,text,text),cima_org_private.revoke_assignment(uuid,text),
  cima_org_private.lookup_account(text),public.cima_org_is_admin(),
  public.cima_org_request_claim(text,text,text),public.cima_org_review_claim(uuid,text,text,text),
  public.cima_org_assign(text,text,uuid,text,text),public.cima_org_revoke(uuid,text),
  public.cima_org_lookup_account(text) to authenticated;
