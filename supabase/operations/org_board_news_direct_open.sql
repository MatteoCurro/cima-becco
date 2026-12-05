begin;
-- Only after the dedicated News end-to-end rollout review. Not a migration.
grant execute on function public.cima_org_publish_news_direct(text,text,uuid,uuid,jsonb) to authenticated;
commit;
