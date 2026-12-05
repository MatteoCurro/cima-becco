begin;
-- Existing publications, direct Course and legacy editing remain available.
revoke execute on function public.cima_org_publish_news_direct(text,text,uuid,uuid,jsonb) from authenticated;
commit;
