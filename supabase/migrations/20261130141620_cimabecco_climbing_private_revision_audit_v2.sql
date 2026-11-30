-- Keep reviewer/editor audit and non-public author UUIDs out of public API.
-- Public attribution uses climbing_approved_credits filtered by profile visibility.
drop policy if exists climbing_revisions_read_public on public.climbing_entity_revisions;
create policy climbing_revisions_read_author_or_admin on public.climbing_entity_revisions
 for select to authenticated using (
 author_id=(select auth.uid()) or (
 ((auth.jwt()->'app_metadata'->>'cimabecco_role')='admin')
 and ((auth.jwt()->'app_metadata'->>'cimabecco_owner')='true')));
revoke select on public.climbing_entity_revisions from anon;
grant select on public.climbing_entity_revisions to authenticated;
