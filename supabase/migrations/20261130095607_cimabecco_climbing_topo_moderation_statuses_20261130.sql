-- Synced from Supabase migration history version 20261130095607.
-- User RLS permits only editing pending_review drafts. Editorial review is future work.
alter table public.climbing_topo_drafts
 drop constraint climbing_topo_drafts_review_status_check;
alter table public.climbing_topo_drafts
 add constraint climbing_topo_drafts_review_status_check
 check (review_status in ('pending_review','approved','rejected','needs_changes'));
comment on column public.climbing_topo_drafts.review_status is
 'Only user drafts (pending_review) are writable via RLS. Later editorial moderation can review via separately privileged workflow; no automatic atlas publication.';
