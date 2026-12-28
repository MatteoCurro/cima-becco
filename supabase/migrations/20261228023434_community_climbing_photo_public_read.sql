begin;
alter policy climbing_photo_read on public.cima_climbing_photos to authenticated;
create policy climbing_photo_anon_read on public.cima_climbing_photos for select to anon using (status='approved');
commit;
