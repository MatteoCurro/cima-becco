-- Historical published-path conflict checks need the path as leading key.
-- Non-unique and partial: does not alter canonical path or release membership.
CREATE INDEX IF NOT EXISTS release_members_public_path_entity_idx
 ON cima_atlas_v2_private.release_members(public_path,entity_id)
 WHERE public_path IS NOT NULL;
