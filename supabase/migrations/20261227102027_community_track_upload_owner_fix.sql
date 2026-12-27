create or replace function cima_social_private.reserve_track_upload() returns boolean language plpgsql volatile security definer set search_path='' as $$
declare v_owner uuid:=(select auth.uid());
begin
 if v_owner is null then return false; end if;
 perform pg_advisory_xact_lock(hashtextextended(v_owner::text,2));
 if (select count(*) from cima_social_private.track_upload_attempts a where a.owner_id=v_owner and a.created_at>clock_timestamp()-interval '1 day')>=20 then return false; end if;
 if (select count(*) from storage.objects o where o.bucket_id='community-tracks' and (storage.foldername(o.name))[1]=v_owner::text)>=200 then return false; end if;
 insert into cima_social_private.track_upload_attempts(owner_id) values(v_owner);
 return true;
end $$;
