create or replace function public.cima_community_photo_reserve(p_user uuid,p_track uuid,p_id uuid,p_segment integer,p_point integer,p_caption text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(p_user::text,1));
 if not exists(select 1 from public.cima_community_tracks where id=p_track and owner_id=p_user) then return false; end if;
 if (select count(*) from cima_social_private.photo_attempts where owner_id=p_user and created_at>clock_timestamp()-interval '1 day')>=20 then return false; end if;
 if (select count(*) from public.cima_community_track_photos where track_id=p_track)>=50 then return false; end if;
 insert into cima_social_private.photo_attempts(owner_id) values(p_user);
 insert into public.cima_community_track_photos(id,track_id,owner_id,storage_path,segment_index,point_index,caption,status)
 values(p_id,p_track,p_user,p_user::text||'/'||p_id::text||'.jpg',p_segment,p_point,p_caption,'approved');
 return true;
end $$;
