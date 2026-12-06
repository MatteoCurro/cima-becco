import {beforeEach,describe,expect,it,vi} from 'vitest';
import {adminOverviewHref,readAdminOverview,readAdminOverviewView} from './editorialAdminOverview';
const h=vi.hoisted(()=>({role:vi.fn(),from:vi.fn(),token:vi.fn(),calls:[] as string[]}));
vi.mock('./api',()=>({supabase:{from:h.from,rpc:h.role}}));
vi.mock('./organizationClaimRequest',async load=>({
  ...await load<typeof import('./organizationClaimRequest')>(),verifiedSession:h.token,
}));
const at='2026-12-01T10:00:00Z', id='00000000-0000-4000-8000-000000000001', uid='00000000-0000-4000-8000-000000000099';
const gym={id,kind:'gym',atlas_id:'it-gym-0099',target:{display_name:'Palestra prova'}};
const signal=()=>new AbortController().signal;
const builder=(table:string,value:unknown)=>{
  const o={then:(fn:(v:unknown)=>unknown)=>Promise.resolve(value).then(fn)} as Record<string,unknown>;
  for(const name of ['setHeader','abortSignal','select','eq','is','lte','or','order','range','in']){
    o[name]=vi.fn((...args:unknown[])=>{h.calls.push([table,name,JSON.stringify(args)].join(' '));return o;});
  }
  return o;
};

beforeEach(()=>{
  vi.resetAllMocks();h.calls.length=0;
  h.token.mockResolvedValue({token:'isolated-test',confirmed:true});
  h.role.mockImplementation(()=>builder('admin',{data:true,error:null}));
});

describe('global editorial console',()=>{
  it('uses explicit global routes and leaves the existing catalog/target and Media routes alone',()=>{
    expect(readAdminOverviewView('')).toBeNull();
    expect(readAdminOverviewView('?vista=media')).toBeNull();
    expect(readAdminOverviewView('?vista=riscatti&tipo=gym&scheda=it-gym-0001')).toBeNull();
    expect(readAdminOverviewView('?vista=riscatti&vista=incarichi')).toBeNull();
    expect(readAdminOverviewView('?vista=riscatti')).toBe('claims');
    expect(adminOverviewHref('assignments')).toBe('/amministrazione/?vista=incarichi');
  });
  it('never sends a global query for an unverified, denied or aborted session',async()=>{
    h.token.mockResolvedValueOnce(null);
    await expect(readAdminOverview(uid,'claims',0,signal())).rejects.toThrow();
    expect(h.role).not.toHaveBeenCalled();
    h.role.mockImplementationOnce(()=>builder('admin',{data:false,error:null}));
    await expect(readAdminOverview(uid,'assignments',0,signal())).rejects.toThrow();
    const cancelled=new AbortController();cancelled.abort();
    await expect(readAdminOverview(uid,'claims',0,cancelled.signal)).rejects.toThrow();
    expect(h.from).not.toHaveBeenCalled();
  });
  it('uses exact independent counts and excludes expired/revoked assignments',async()=>{
    let n=1;
    h.from.mockImplementation(table=>builder(table,{count:n++,error:null}));
    await expect(readAdminOverview(uid,'overview',0,signal())).resolves.toEqual({
      view:'overview',claims:1,managers:2,editors:3,targets:4,
    });
    expect(h.calls.filter(c=>c.includes('select')&&c.includes('"head":true'))).toHaveLength(4);
    expect(h.calls).toContain('cima_org_assignments is ["revoked_at",null]');
    expect(h.calls.some(c=>c.includes('valid_until.is.null,valid_until.gt.'))).toBe(true);
    expect(h.role).toHaveBeenCalledTimes(2);
  });
  it('paginates the oldest pending claims and never requests claimant IDs or evidence',async()=>{
    h.from.mockImplementation(table=>builder(table,{count:27,error:null,data:[{...gym,created_at:at}]}));
    await expect(readAdminOverview(uid,'claims',1,signal())).resolves.toEqual({
      view:'claims',count:27,rows:[{id,kind:'gym',atlasId:gym.atlas_id,name:'Palestra prova',date:at}],
    });
    expect(h.calls).toContain('cima_org_claims range [20,39]');
    expect(h.calls).toContain('cima_org_claims eq ["status","requested"]');
    expect(h.calls.some(c=>c.includes('requester_id')||c.includes('evidence_note'))).toBe(false);
  });
  it('only looks up public nicknames of accounts on the displayed assignment page',async()=>{
    h.from.mockImplementation(table=>builder(table,table==='cima_public_profiles'
      ? {data:[{user_id:uid,display_name:'Daino'}],error:null}
      : {count:1,error:null,data:[{...gym,user_id:uid,role:'editor',valid_from:at,valid_until:null}]}));
    const r=await readAdminOverview(uid,'assignments',0,signal());
    expect(r).toMatchObject({view:'assignments',rows:[{role:'editor',publicName:'Daino'}]});
    expect(h.calls).toContain('cima_public_profiles eq ["is_public",true]');
    expect(h.calls).toContain('cima_public_profiles in ["user_id",["'+uid+'"]]');
    expect(h.calls.some(c=>c.includes('email'))).toBe(false);
  });
  it('does not present an owner subset as global if admin permission changes during loading',async()=>{
    h.from.mockImplementation(table=>builder(table,{count:0,error:null,data:[]}));
    h.role.mockImplementationOnce(()=>builder('admin',{data:true,error:null}))
      .mockImplementationOnce(()=>builder('admin',{data:false,error:null}));
    await expect(readAdminOverview(uid,'claims',0,signal())).rejects.toThrow();
  });
});
