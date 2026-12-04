-- Read-only preflight on an isolated database. Does not read auth.users.
do $$
declare bad text; allowed text[];
begin
  select array_agg(p.proname order by p.proname) into allowed
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname ~ '^cima_(org_|cms_|gym_gallery_|admin_description_|admin_review_description_)'
      and has_function_privilege('anon',p.oid,'EXECUTE');
  if allowed is distinct from array['cima_cms_description_public','cima_gym_gallery_public']::text[] then
    raise exception 'Unexpected anonymous RPC surface: %', allowed;
  end if;
  select string_agg(n.nspname||'.'||c.relname,', ') into bad
    from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where c.relkind in ('r','p') and n.nspname in ('cima_cms_private','cima_org_private','cima_gallery_private')
      and (not c.relrowsecurity or
      has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') or
      has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'));
  if bad is not null then raise exception 'Unexpected private-table grant or non-RLS relation: %',bad; end if;
  if not has_table_privilege('anon','public.cima_org_targets','SELECT') or
     has_table_privilege('anon','public.cima_org_targets','INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') or
     has_table_privilege('anon','public.cima_admins','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') or
     has_table_privilege('anon','public.cima_org_claims','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') or
     has_table_privilege('anon','public.cima_org_assignments','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') then
    raise exception 'Unexpected anonymous org registry/table grants';
  end if;
  if exists(select from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public'
    and c.relname in ('cima_org_targets','cima_admins','cima_org_claims','cima_org_assignments')
    and (not c.relrowsecurity or
      has_table_privilege('authenticated',c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'))) then
    raise exception 'Unexpected authenticated org direct-write grant or missing RLS';
  end if;
end
$$;
