/** Read-only public gym media inventory for isolated derivative staging. No SQL, no moderation changes. */
import { readFile } from 'node:fs/promises';
import { verifyClimbingGyms } from './climbing_gyms_v1.mjs';
import { gymPhotoId, selectGymMedia } from '../src/lib/gymMedia.mjs';

const root=new URL('../public/',import.meta.url);
const data=JSON.parse(await readFile(new URL('data/atlas/climbing-gyms-v1.json',root),'utf8'));
const entries=[];
for(const gym of verifyClimbingGyms(data)) {
  for(const item of selectGymMedia(gym.media,gym.slug,'photo')){
    const id=gymPhotoId(item,gym.slug);
    if(id)entries.push({ slug:gym.slug, id, url:item.url });
  }
}
if(!entries.length)throw Error('No approved local gym photos found');
process.stdout.write(JSON.stringify({version:1,entries})+'\n');
