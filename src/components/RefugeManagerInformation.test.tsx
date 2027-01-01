import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {RefugeManagerInformation,RefugePublicInformation} from './RefugeManagerInformation';
import {OrganizationCanonicalDescription} from './OrganizationCanonicalDescription';
const f=vi.hoisted(()=>({rpc:vi.fn(),row:vi.fn(),session:vi.fn()}));
vi.mock('../lib/api',()=>({supabase:{
 from:()=>({select:()=>({eq:()=>({abortSignal:()=>({maybeSingle:f.row})})})}),
 rpc:(name:string,params:Record<string,unknown>)=>f.rpc(name,params)
}}));
vi.mock('../lib/organizationClaimRequest',()=>({verifiedSession:f.session}));
vi.mock('./EditorialFields',()=>({EditorialField:({label,value,disabled,onChange}:{label:string;value:string;disabled:boolean;onChange:(v:string)=>void})=><label>{label}<textarea value={value} disabled={disabled} onChange={e=>onChange(e.target.value)}/></label>}));
const atlasId='cai:123',accountId='account';
const current='2026-12-29T08:00:00Z',next='2026-12-30T08:00:00Z';
const info={description:'Testo principale',opening:'Estate',phone:'123',email:null,website:null,booking_url:null,updated_at:current};
const assignment='12345678-0000-4000-8000-000000000001',revision='12345678-0000-4000-8000-000000000002',base='a'.repeat(32);
const snapshot={assignment,revision_id:revision,base_content_md5:base,description:'Testo principale',state:'ready'};
afterEach(()=>{cleanup();vi.resetAllMocks();});
it('pubblica nota del gestore e recapiti solo sul rifugio affidato con versione attesa',async()=>{
 f.row.mockResolvedValue({data:info,error:null});
 f.rpc.mockResolvedValue({data:next,error:null});
 render(<RefugeManagerInformation atlasId={atlasId}/>);
 expect(screen.queryByLabelText('Presentazione')).toBeNull();
 const note=await screen.findByLabelText('Nota del gestore (facoltativa)') as HTMLTextAreaElement;
 await waitFor(()=>expect(note.value).toBe('Testo principale'));
 fireEvent.change(note,{target:{value:'Nota apertura straordinaria.'}});
 fireEvent.change(screen.getByLabelText('Sito web'),{target:{value:'https://example.org'}});
 fireEvent.click(screen.getByRole('button',{name:'Pubblica informazioni'}));
 expect(await screen.findByText('Informazioni pubblicate sulla scheda.')).toBeTruthy();
 expect(f.rpc).toHaveBeenCalledTimes(1);
 expect(f.rpc).toHaveBeenCalledWith('cima_org_set_refuge_information',{p_atlas_id:atlasId,p_expected_updated_at:current,p_description:'Nota apertura straordinaria.',p_opening:'Estate',p_phone:'123',p_email:'',p_website:'https://example.org',p_booking_url:''});
});
it('non ripete la descrizione principale in Dal gestore, mantenendo apertura e recapiti',async()=>{
 f.row.mockResolvedValue({data:info,error:null});
 render(<RefugePublicInformation atlasId={atlasId} canonicalDescription="Testo principale"/>);
 expect(await screen.findByRole('heading',{name:'Dal gestore'})).toBeTruthy();
 expect(screen.queryByText('Testo principale')).toBeNull();
 expect(screen.getByText('Estate')).toBeTruthy();
 expect(screen.getByRole('link',{name:'Chiama 123'}).getAttribute('href')).toBe('tel:123');
});
it('pubblica il testo principale tramite editor canonico e RPC versionata autenticata, non tramite le informazioni del gestore',async()=>{
 f.session.mockResolvedValue({confirmed:true,token:'verified-session'});
 const setHeader=vi.fn(),abortSignal=vi.fn();
 f.rpc.mockImplementation((name:string)=>{
  const response=name.endsWith('_get')?snapshot:{...snapshot,description:'Nuovo testo principale',state:'queued',revision_id:null};
  return {setHeader:(key:string,value:string)=>{setHeader(key,value);return {abortSignal:(signal:AbortSignal)=>{abortSignal(signal);return Promise.resolve({data:response,error:null});}};}};
 });
 render(<OrganizationCanonicalDescription kind="refuge" atlasId={atlasId} accountId={accountId}/>);
 fireEvent.change(await screen.findByLabelText('Testo della scheda'),{target:{value:'Nuovo testo principale'}});
 fireEvent.click(screen.getByRole('button',{name:'Pubblica'}));
 expect(await screen.findByText(/Non richiede approvazione/)).toBeTruthy();
 expect(f.rpc.mock.calls).toEqual([
  ['cima_org_canonical_description_get',{p_kind:'refuge',p_atlas_id:atlasId}],
  ['cima_org_canonical_description_publish',{p_kind:'refuge',p_atlas_id:atlasId,p_assignment:assignment,p_expected_revision:revision,p_expected_base:base,p_description:'Nuovo testo principale'}]
 ]);
 expect(setHeader.mock.calls).toEqual([['Authorization','Bearer verified-session'],['Authorization','Bearer verified-session']]);
 expect(abortSignal).toHaveBeenCalledTimes(2);
 expect(screen.queryByRole('button',{name:'Pubblica'})).toBeNull();
});
it('non espone editor canonico e non invoca RPC se la sessione non è confermata',async()=>{
 f.session.mockResolvedValue({confirmed:false,token:'unconfirmed'});
 render(<OrganizationCanonicalDescription kind="refuge" atlasId={atlasId} accountId={accountId}/>);
 await screen.findByText('Descrizione non disponibile per questo incarico.');
 expect(screen.queryByLabelText('Testo della scheda')).toBeNull();
 expect(f.rpc).not.toHaveBeenCalled();
});
