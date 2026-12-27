begin;
alter policy community_tracks_insert on public.cima_community_tracks with check (owner_id=(select auth.uid()) and visible and cima_social_private.own_track_file_exists(storage_path));
commit;
