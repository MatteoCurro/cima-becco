import { afterEach,describe,expect,it,vi } from 'vitest';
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

const request=vi.hoisted(()=>({rpc:vi.fn(),header:vi.fn(),signal:vi.fn(),identity:vi.fn()}));
vi.mock('../lib/api',()=>({SUPABASE_CONFIGURED:true,supabase:{rpc:request.rpc}}));
vi.mock('../lib/organizationClaimRequest',()=>({verifiedSession:request.identity}));
afterEach(()=>{vi.unstubAllEnvs();vi.resetModules();vi.clearAllMocks();});

const id='778f5873-4f11-4aa3-8ea4-9f31d6dd1bb8';
function mockReceipt(row:unknown){
  request.rpc.mockReturnValue({setHeader:request.header});
  request.header.mockReturnValue({abortSignal:request.signal});
  request.signal.mockResolvedValue({data:[row],error:null});
}
describe('revoke GPX sharing',()=>{
  it('sends only the private submission ID and false with a checked owner session',async()=>{
    vi.stubEnv('VITE_COMMUNITY_GPX_ENABLED','true');
    const {makeMyGpxPrivate}=await import('./gpxContributionApi');
    const signal=new AbortController().signal;
    request.identity.mockResolvedValue({confirmed:true,token:'owner-test-token'});
    mockReceipt({id,status:'approved',public_id:null});
    await expect(makeMyGpxPrivate('owner',id,signal)).resolves.toBeUndefined();
    expect(request.identity).toHaveBeenCalledWith('owner',signal);
    expect(request.rpc).toHaveBeenCalledWith('cima_gpx_set_visibility',{p_submission_id:id,p_share_publicly:false});
    expect(request.header).toHaveBeenCalledWith('Authorization','Bearer owner-test-token');
    expect(request.signal).toHaveBeenCalledWith(signal);
  });
  it('fails closed on wrong topic, non-private receipt, and unconfirmed account',async()=>{
    vi.stubEnv('VITE_COMMUNITY_GPX_ENABLED','true');
    const {makeMyGpxPrivate}=await import('./gpxContributionApi');
    const signal=new AbortController().signal;
    request.identity.mockResolvedValueOnce({confirmed:true,token:'owner-test-token'})
      .mockResolvedValueOnce({confirmed:true,token:'owner-test-token'}).mockResolvedValueOnce(null);
    mockReceipt({id:'another',status:'approved',public_id:null});
    await expect(makeMyGpxPrivate('owner',id,signal)).rejects.toThrow('confermare');
    mockReceipt({id,status:'approved',public_id:'still-shared'});
    await expect(makeMyGpxPrivate('owner',id,signal)).rejects.toThrow('confermare');
    await expect(makeMyGpxPrivate('other',id,signal)).rejects.toThrow('confermare');
    expect(request.rpc).toHaveBeenCalledTimes(2);
  });
});
