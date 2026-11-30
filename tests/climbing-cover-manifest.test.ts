import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';
import {buildClimbingPermalinks} from '../src/lib/climbingPermalinks.mjs';
import {parseApprovedClimbingCovers} from '../src/lib/climbingCoverPhotos';

const curated=JSON.parse(readFileSync('public/data/atlas/climbing-curated-public-v1.json','utf8'));
const topo=JSON.parse(readFileSync('public/data/atlas/climbing-photo-topos-approved-v1.json','utf8'));
const raw=JSON.parse(readFileSync('public/data/atlas/climbing-cover-photos-approved-v1.json','utf8'));
const links=buildClimbingPermalinks(curated.records);
const bySiteSlug=new Map(links.rows.filter((r:{kind:string})=>r.kind==='site')
  .map((r:{slug:string;id:string})=>[r.slug,r.id]));
describe('editorially approved climbing cover crosswalk',()=>{
  it('only accepts explicitly approved Commons media',()=>{
    const approved=parseApprovedClimbingCovers(raw);
    expect(approved.photos.length).toBeGreaterThan(0);
    expect(()=>parseApprovedClimbingCovers({...raw,qualityGate:'G0'})).toThrow();
    expect(()=>parseApprovedClimbingCovers({...raw,photos:[{...raw.photos[0],sourcePageUrl:'http://example.test/'}]})).toThrow();
  });
  it('matches every cover to one existing G1 crag via exact slug or reviewed photographic anchor',()=>{
    for(const cover of raw.photos){
      let siteId=bySiteSlug.get(cover.siteSlug);
      if(cover.anchorTopoFile){
        const photo=topo.photos.find((p:{commonsFile:string})=>p.commonsFile===cover.anchorTopoFile);
        expect(photo,'G1 topo anchor must exist').toBeDefined();
        siteId=links.byRecord.get(photo.routes[0].curatedRouteId)?.siteId;
      }
      expect(siteId,'Cover must match one published G1 site: '+cover.siteSlug).toBeTruthy();
      if(cover.role==='local-rock-context')expect(cover.depicted).toBeTruthy();
    }
  });
});
