-- Enable only the direct publication command; existing Board gates are not modified.
begin;
do $board$
begin
  if not has_function_privilege('authenticated','public.cima_org_save_board_draft(text,text,uuid,uuid,jsonb,jsonb)','execute')
     or not has_function_privilege('authenticated','public.cima_org_update_board_draft(text,text,uuid,uuid,integer,uuid,jsonb,jsonb,boolean)','execute')
     or not has_function_privilege('authenticated','public.cima_org_board_publication_state(text,text,uuid,uuid)','execute')
     or not has_function_privilege('authenticated','public.cima_org_set_board_publication(text,text,uuid,uuid,integer,integer,integer,text)','execute')
     or not has_function_privilege('anon','public.cima_org_read_published_board(text,text)','execute') then
    raise exception 'Board grants unavailable';
  end if;
  perform 1 from cima_cms_private.org_board_publication_settings where singleton and enabled for share;
  if not found then raise exception 'The existing Board must already be public'; end if;
end
$board$;
grant execute on function public.cima_org_publish_board_direct(text,text,uuid,uuid,integer,integer,integer,uuid,jsonb,jsonb) to authenticated;
commit;
