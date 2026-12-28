begin;
grant select,delete on public.cima_climbing_photos,public.cima_community_track_photos to service_role;
grant update(status) on public.cima_climbing_photos,public.cima_community_track_photos to service_role;
commit;
