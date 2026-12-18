-- Preserve existing path constraints and add only typed canonical C2C route paths.
begin;
do $$
declare def text;
begin
 perform pg_advisory_xact_lock(45320261211);
 if exists(select 1 from cima_atlas_v2_private.release_head where stage_id is not null) then raise exception 'release staged';end if;
 select pg_get_constraintdef(oid) into def from pg_constraint where conrelid='cima_atlas_v2_private.release_members'::regclass and conname='release_members_public_path_check';
 if def is null or position('/falesie/' in def)=0 or position('/cime/' in def)=0 or position('sci-alpinismo' in def)>0 then raise exception 'unexpected release path constraint';end if;
 execute 'alter table cima_atlas_v2_private.release_members drop constraint release_members_public_path_check, add constraint release_members_public_path_check CHECK ('||substring(def from 8 for length(def)-8)||' OR public_path ~ ''^/(sci-alpinismo|vie-alpinistiche|itinerari)/[a-z0-9]+(-[a-z0-9]+)*-c2c-[1-9][0-9]*/$'')';
end $$;
commit;
