\set ON_ERROR_STOP on
set role anon;
do $test$
begin
  if (select count(*) from public.cima_org_targets where kind='gym')<>2 or
      (select count(*) from public.cima_org_targets where kind='cai')<>2 then
    raise exception 'unexpected pilot scope';
  end if;
  if has_table_privilege('public.cima_admins','select') then
    raise exception 'anon can read admin allowlist';
  end if;
end
$test$;
reset role;
set role authenticated;
do $test$
begin
  if has_table_privilege('public.cima_admins','insert') or has_table_privilege('public.cima_admins','update')
      or has_table_privilege('public.cima_admins','delete') then
    raise exception 'client can modify admin allowlist';
  end if;
  if public.cima_org_is_admin() then raise exception 'anon claims admin'; end if;
end
$test$;
reset role;
do $test$
begin
  if exists(select from public.cima_admins) or exists(select from public.cima_org_assignments)
      or exists(select from public.cima_org_claims) or exists(select from public.cima_org_posts) then
    raise exception 'dry run must not provision any account or content';
  end if;
end
$test$;
