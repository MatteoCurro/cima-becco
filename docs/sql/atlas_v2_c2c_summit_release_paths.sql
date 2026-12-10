alter table cima_atlas_v2_private.release_members drop constraint release_members_public_path_check;
alter table cima_atlas_v2_private.release_members add constraint release_members_public_path_check check(public_path is null or public_path ~ '^/falesie/[a-z0-9-]+(/(vie|settori)/[a-z0-9-]+)?/$' or (public_path ~ '^/cime/[a-z0-9]+(-[a-z0-9]+)*/$' and public_path !~ '^/cime/c2c-[1-9][0-9]*/$'));
create unique index release_members_public_path_unique on cima_atlas_v2_private.release_members(export_sha256,public_path) where public_path is not null;
