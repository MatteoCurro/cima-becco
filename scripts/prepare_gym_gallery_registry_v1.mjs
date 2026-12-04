import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { verifyClimbingGyms } from './climbing_gyms_v1.mjs';
import { gymPhotoId, selectGymMedia } from '../src/lib/gymMedia.mjs';

const root = new URL('../public/', import.meta.url);
const data = JSON.parse(await readFile(new URL('data/atlas/climbing-gyms-v1.json', root), 'utf8'));
const gyms = verifyClimbingGyms(data);
const rows = [];
for (const gym of gyms) {
  const localPhotos = selectGymMedia(gym.media, gym.slug, 'photo').filter(x => gymPhotoId(x, gym.slug));
  if (localPhotos.length > 128) throw new Error('Review gallery limit for ' + gym.id);
  for (const [index, photo] of localPhotos.entries()) {
    const bytes = await readFile(new URL(photo.url.slice(1), root));
    if (photo.url.endsWith('.webp') && (bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WEBP')) {
      throw new Error('Invalid local WebP: ' + photo.url);
    }
    rows.push([gym.id, gymPhotoId(photo, gym.slug), index, createHash('sha256').update(bytes).digest('hex')]);
  }
}
if (!rows.length) throw new Error('Empty approved gallery registry, check the selected snapshot.');
const literal = value => typeof value === 'number' ? String(value) : "'" + value.replaceAll("'", "''") + "'";
process.stdout.write(`-- Generated for the exact release catalogue; apply only after the gym registry is seeded.
begin;
create temporary table gym_gallery_seed (atlas_id text, media_id text, base_order int, asset_sha256 text, primary key(atlas_id,media_id)) on commit drop;
insert into gym_gallery_seed values
${rows.map(row => '(' + row.map(literal).join(',') + ')').join(',\n')};
do $$ begin
  if exists(select 1 from gym_gallery_seed s where not exists(
    select 1 from public.cima_org_targets t where t.kind='gym' and t.atlas_id=s.atlas_id and t.active
  )) then raise exception 'Gallery registry requires active gym targets'; end if;
  if exists(select 1 from gym_gallery_seed s join cima_gallery_private.inventory i using(atlas_id,media_id)
    where i.asset_sha256<>s.asset_sha256) then
    raise exception 'A published media ID was assigned new bytes; use a new approved asset name';
  end if;
end $$;
insert into cima_gallery_private.inventory (atlas_id,media_id,base_order,asset_sha256)
select atlas_id,media_id,base_order,asset_sha256 from gym_gallery_seed
on conflict(atlas_id,media_id) do update set base_order=excluded.base_order,active=true;
update cima_gallery_private.inventory i set active=false where active and not exists(
  select 1 from gym_gallery_seed s where s.atlas_id=i.atlas_id and s.media_id=i.media_id);
commit;
`);
