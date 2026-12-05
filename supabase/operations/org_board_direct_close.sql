-- Stop only the new direct command. Do not remove published content or stop the existing Board.
begin;
revoke all on function public.cima_org_publish_board_direct(text,text,uuid,uuid,integer,integer,integer,uuid,jsonb,jsonb) from public,anon,authenticated;
commit;
