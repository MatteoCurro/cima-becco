import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';

const {rpc,abortSignal}=vi.hoisted(()=>({rpc:vi.fn(),abortSignal:vi.fn()}));
vi.mock('./api',()=>({supabase:{rpc}}));
vi.mock('./communityAccess',()=>({COMMUNITY_ACCOUNTS_READY:true}));

const scope={kind:'gym',atlasId:'it-gym-0001'} as const;
const assignment='00000000-0000-4000-8000-000000000001';
const attempt='00000000-0000-4000-8000-000000000002';
const id='00000000-0000-4000-8000-000000000003';
const signal=new AbortController().signal;
const draft={post:{post_type:'news',title:'Notizia sintetica',body:'Prova',
  body_v1:{version:1,body:{type:'doc',content:[]}}},sessions:[]} as const;

beforeEach(()=>{
  vi.resetModules();
  vi.stubEnv('VITE_ORG_PRIVATE_BOARD_ENABLED','true');
  vi.stubEnv('VITE_ORG_BOARD_PUBLICATION_ENABLED','true');
  vi.stubEnv('VITE_ORG_NEWS_RICH_EDITOR_ENABLED','true');
  vi.stubEnv('VITE_ORG_DIRECT_RICH_NEWS_ENABLED','true');
  vi.stubEnv('VITE_ORG_DIRECT_COURSE_ENABLED','false');
  rpc.mockReset().mockReturnValue({abortSignal});
  abortSignal.mockReset().mockResolvedValue({data:{id,revision:2,publication_generation:1},error:null});
});
afterEach(()=>vi.unstubAllEnvs());

describe('direct formatted News',()=>{
  it('uses only the News RPC even if the course pilot is off',async()=>{
    const api=await import('./privateOrganizationBoard');
    expect(api.DIRECT_COURSE_PUBLICATION_READY).toBe(false);
    expect(await api.publishNewBoardNews(scope,assignment,draft,attempt,signal))
      .toEqual({status:'published',id,revision:2,generation:1});
    expect(rpc).toHaveBeenCalledExactlyOnceWith('cima_org_publish_news_direct',{
      p_kind:scope.kind,p_atlas_id:scope.atlasId,p_expected_assignment:assignment,p_attempt_id:attempt,p_post:draft.post,
    });
    expect(abortSignal).toHaveBeenCalledExactlyOnceWith(signal);
  });
  it.each(['VITE_ORG_PRIVATE_BOARD_ENABLED','VITE_ORG_BOARD_PUBLICATION_ENABLED','VITE_ORG_NEWS_RICH_EDITOR_ENABLED',
    'VITE_ORG_DIRECT_RICH_NEWS_ENABLED'])('stays closed without %s even with Course on',async(flag)=>{
    vi.stubEnv(flag,'false');
    vi.stubEnv('VITE_ORG_DIRECT_COURSE_ENABLED','true');
    const api=await import('./privateOrganizationBoard');
    expect(await api.publishNewBoardNews(scope,assignment,draft,attempt,signal)).toEqual({status:'denied'});
    expect(rpc).not.toHaveBeenCalled();
  });
  it('does not send an unformatted item or sessions, nor accept an unconfirmed response',async()=>{
    const api=await import('./privateOrganizationBoard');
    expect(await api.publishNewBoardNews(scope,assignment,{...draft,post:{...draft.post,body_v1:null}},attempt,signal))
      .toEqual({status:'invalid'});
    expect(await api.publishNewBoardNews(scope,assignment,{...draft,sessions:[{}]},attempt,signal)).toEqual({status:'invalid'});
    expect(rpc).not.toHaveBeenCalled();
    abortSignal.mockResolvedValueOnce({data:{id,revision:2,publication_generation:2},error:null});
    expect(await api.publishNewBoardNews(scope,assignment,draft,attempt,signal)).toEqual({status:'unknown'});
  });
});
