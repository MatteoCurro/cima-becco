-- Operational SQL for the organization Board only. Never run via automatic app boot.
begin;
-- Public projection remains gated until an explicit, independently reviewed activation.
do $board$
begin
  if not has_function_privilege('authenticated','public.cima_org_set_board_publication(text,text,uuid,uuid,integer,integer,integer,text)','execute')
     or not has_function_privilege('anon','public.cima_org_read_published_board(text,text)','execute') then
    raise exception 'Board grants unavailable';
  end if;
  update cima_cms_private.org_board_publication_settings set enabled=true where singleton;
  if not found then raise exception 'Board settings missing'; end if;
end
$board$;
commit;
