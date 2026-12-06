import { describe,expect,it } from 'vitest';
import { prepareGpxProposal,type GpxProposal } from './gpxContributionApi';

const proposal:GpxProposal={
  title:'Escursione di prova',description:'Dalla partenza si segue la traccia esistente.',
  kind:'hike',allowDeviceElevation:false,sharePublicly:false,track:{
    points:[[11.90,46.50,100],[11.91,46.51,102],[11.92,46.52,110],[11.93,46.53,120]],
    elevations:[100,102,null,120],
    times:[1700000000000,1700000002000,1700000012000,1700000022000],
    segments:[{startIndex:0,endIndexExclusive:2,trackIndex:0},{startIndex:2,endIndexExclusive:4,trackIndex:0}],
  },
};
const max={max_segments:2,max_points:4,max_payload_bytes:12000};
describe('editable GPX proposal envelope',()=>{
  it('sends geometry in separate segments with no timestamps and exact consent version',()=>{
    const args=prepareGpxProposal(proposal,max);
    expect(args.p_segments).toEqual([[[11.90,46.50],[11.91,46.51]],[[11.92,46.52],[11.93,46.53]]]);
    expect(args.p_metadata).toMatchObject({category:'hike',license:'CC-BY-4.0',consent_version:'gpx-v1',share_publicly:false});
    expect(JSON.stringify(args)).not.toContain('1700000000000');
  });
  it('uses only measured elevations and rejects breached backend limits',()=>{
    const measured={...proposal,allowDeviceElevation:true};
    expect(prepareGpxProposal(measured,max).p_segments[0][0]).toEqual([11.90,46.50,100]);
    expect(()=>prepareGpxProposal(measured,{...max,max_points:3})).toThrow('limiti');
    expect(()=>prepareGpxProposal(measured,{...max,max_payload_bytes:10})).toThrow('limiti');
  });
});
