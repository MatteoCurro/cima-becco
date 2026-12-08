// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';

const f=vi.hoisted(()=>({
  account:null as string|null,allowed:false,reviewed:false,stale:false,
  rpc:[] as {name:string;params:Record<string,string>;auth:string}[],
}));
const id='883c2d33-4a2d-49e7-9e23-2c2c7287f72d';
const title='Sentiero di collaudo';
const row={id,title,category:'hike',point_count:4,segment_count:2,distance_m:271,
  created_at:'2026-12-05T16:30:01Z',review_reasons:['large_segment_gap']};
vi.mock('../lib/auth',()=>({useAuthUser:()=>f.account?{id:f.account}:null}));
vi.mock('../lib/communityAccess',()=>({COMMUNITY_ACCOUNTS_READY:true}));
vi.mock('../lib/organizationClaimRequest',()=>({
  canonicalClaimScope:()=>false,verifiedSession:async(id:string)=>id===f.account?{confirmed:true,token:'fixture-'+id}:null,
}));
vi.mock('../lib/editorialCms',()=>({isEditorialAdmin:async()=>f.allowed}));
vi.mock('../lib/api',()=>({
  supabase:{rpc:(name:string,params:Record<string,string>)=>({
    setHeader:(key:string,auth:string)=>({abortSignal:async (signal:AbortSignal)=>{
      if(key!=='Authorization'||signal.aborted)throw Error('Missing scoped authorization');
      f.rpc.push({name,params,auth});
      if(name==='cima_gpx_list_review_queue')return {data:f.reviewed?[]:[row],error:null};
      if(name==='cima_gpx_review_detail')return {data:[{...row,status:'pending',gain_m:null,loss_m:null,
        metadata:{title,category:'hike',description:'Verifica i due tratti separati.'},
        segments:[[[11,46],[11.001,46.001]],[[12,47],[12.001,47.001]]]}],error:null};
      if(name==='cima_gpx_review'&&f.stale)return {data:null,error:{code:'22023'}};
      if(name==='cima_gpx_review'){f.reviewed=true;return {data:[{id,status:params.p_decision,public_id:null}],error:null};}
      throw Error('Unexpected fixture RPC');
    }}),
  })},
}));
vi.mock('./SiteChrome',()=>({SiteHeader:()=>null,Wordmark:()=> <span>Cima Becco</span>}));
vi.mock('./AuthModal',()=>({AuthModal:()=>null}));
vi.mock('./OrganizationEditorialCms',()=>({OrganizationEditorialCms:()=> <p>Catalogo esistente</p>}));

beforeEach(()=>{
  vi.stubEnv('VITE_COMMUNITY_GPX_ENABLED','true');
  vi.stubEnv('VITE_EDITORIAL_ADMIN_ENABLED','true');
  f.account=null;f.allowed=false;f.reviewed=false;f.stale=false;f.rpc.length=0;
  window.history.replaceState(null,'','/amministrazione/?vista=gpx');
});
afterEach(()=>{cleanup();vi.unstubAllEnvs();vi.resetModules();});

describe('Revisione GPX nel pannello Amministrazione',()=>{
  it('does not request private GPX or show the nav when the visitor is signed out or denied',async()=>{
    const {EditorialAdminPage}=await import('./EditorialAdminPage');
    const page=render(<EditorialAdminPage/>);
    expect(screen.getByRole('button',{name:'Accedi'})).toBeTruthy();
    expect(f.rpc).toEqual([]);
    f.account='non-admin'; page.rerender(<EditorialAdminPage/>);
    await screen.findByText('Accesso riservato agli amministratori.');
    expect(screen.queryByRole('link',{name:'Tracce da controllare'})).toBeNull();
    expect(f.rpc).toEqual([]);
  });
  it('lets an admin review a segmented trace and confirm with a note, without publishing a private track',async()=>{
    f.account='admin';f.allowed=true;
    const {EditorialAdminPage}=await import('./EditorialAdminPage');
    render(<EditorialAdminPage/>);
    expect(await screen.findByRole('heading',{name:'Tracce da controllare'})).toBeTruthy();
    const item=await screen.findByRole('button',{name:/Sentiero di collaudo/});
    expect(f.rpc.map(r=>r.name)).toEqual(['cima_gpx_list_review_queue']);
    fireEvent.click(item);
    const shape=await screen.findByRole('img',{name:/Schema della traccia/});
    expect(shape.querySelectorAll('path')).toHaveLength(2);
    expect(await screen.findByText('Tratti troppo distanti tra loro')).toBeTruthy();
    expect(screen.queryByText(/Salita:/)).toBeNull();
    fireEvent.click(screen.getByRole('button',{name:'Approva'}));
    const confirm=screen.getByRole('button',{name:'Conferma approvazione'});
    expect(confirm).toHaveProperty('disabled',true);
    fireEvent.change(screen.getByLabelText('Motivazione della decisione'),{target:{value:'   Tratti verificati.  '}});
    fireEvent.click(confirm);
    await screen.findByText('Traccia approvata. Rimane privata.');
    expect(await screen.findByText('Nessuna traccia da controllare.')).toBeTruthy();
    expect(f.rpc.filter(r=>r.name==='cima_gpx_review')).toEqual([{
      name:'cima_gpx_review',params:{p_submission_id:id,p_decision:'approved',p_reason:'Tratti verificati.'},auth:'Bearer fixture-admin',
    }]);
  });
  it('requires a refresh after an outdated decision instead of allowing an immediate retry',async()=>{
    f.account='admin';f.allowed=true;f.stale=true;
    const {EditorialAdminPage}=await import('./EditorialAdminPage');
    render(<EditorialAdminPage/>);
    fireEvent.click(await screen.findByRole('button',{name:/Sentiero di collaudo/}));
    fireEvent.click(await screen.findByRole('button',{name:'Non approvare'}));
    fireEvent.change(screen.getByLabelText('Motivazione della decisione'),{target:{value:'Tratti non continui.'}});
    fireEvent.click(screen.getByRole('button',{name:'Conferma mancata approvazione'}));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Ricarica la coda/);
    expect(screen.queryByRole('button',{name:'Conferma mancata approvazione'})).toBeNull();
    fireEvent.click(screen.getByRole('button',{name:'Ricarica la coda'}));
    await waitFor(()=>expect(f.rpc.filter(r=>r.name==='cima_gpx_list_review_queue')).toHaveLength(2));
    expect(f.rpc.filter(r=>r.name==='cima_gpx_review')).toHaveLength(1);
  });
});
