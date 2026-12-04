-- Operational SQL for the organization Board only. Never run via automatic app boot.
begin;
-- Existing authorization checks in these RPCs continue to require a verified active assignment.
grant execute on function public.cima_org_board_draft_assignment(text,text),
  public.cima_org_save_board_draft(text,text,uuid,uuid,jsonb,jsonb),
  public.cima_org_list_board_drafts(text,text,uuid,uuid),
  public.cima_org_get_board_draft(text,text,uuid,uuid),
  public.cima_org_update_board_draft(text,text,uuid,uuid,integer,uuid,jsonb,jsonb,boolean),
  public.cima_org_board_publication_state(text,text,uuid,uuid),
  public.cima_org_set_board_publication(text,text,uuid,uuid,integer,integer,integer,text) to authenticated;
commit;
