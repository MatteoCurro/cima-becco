// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {OrganizationCanonicalDescription} from './OrganizationCanonicalDescription';

const f=vi.hoisted(()=>({get:vi.fn(),publish:vi.fn()}));
vi.mock('../lib/organizationCanonicalDescription',()=>({readCanonicalDescription:f.get,publishCanonicalDescription:f.publish}));
vi.mock('./EditorialFields',()=>({EditorialField:({label,value,disabled,onChange}:{label:string;value:string;disabled:boolean;onChange:(v:string)=>void})=><label>{label}<textarea value={value} disabled={disabled} onChange={e=>onChange(e.target.value)}/></label>}));
afterEach(()=>{cleanup();vi.resetAllMocks();});
const scope={kind:'refuge' as const,atlasId:'osm:way:1'},accountId='account';
const snapshot={assignment:'assignment',revision_id:'revision',base_content_md5:'base',description:'Originale',state:'ready'};
it('publishes the canonical description directly and reports queued, never review',async()=>{
 f.get.mockResolvedValue(snapshot);
 f.publish.mockResolvedValue({type:'published',snapshot:{...snapshot,description:'Nuovo testo',state:'queued',revision_id:null}});
 render(<OrganizationCanonicalDescription {...scope} accountId={accountId}/>);
 const editor=await screen.findByLabelText('Testo della scheda');
 fireEvent.change(editor,{target:{value:'Nuovo testo'}});
 fireEvent.click(screen.getByRole('button',{name:'Pubblica'}));
 await screen.findByText(/Non richiede approvazione/);
 expect(f.publish).toHaveBeenCalledWith(scope,accountId,snapshot,'Nuovo testo',expect.any(AbortSignal));
 expect(screen.queryByRole('button',{name:'Pubblica'})).toBeNull();
});
it('does not expose publishing controls for a blocked admin draft',async()=>{
 f.get.mockResolvedValue({...snapshot,state:'blocked'});
 render(<OrganizationCanonicalDescription {...scope} accountId={accountId}/>);
 await screen.findByText(/La redazione ha modifiche/);
 expect(screen.queryByRole('button',{name:'Pubblica'})).toBeNull();
 expect((screen.getByLabelText('Testo della scheda') as HTMLTextAreaElement).disabled).toBe(true);
});
it('keeps unsaved text during stale publication recovery',async()=>{
 f.get.mockResolvedValueOnce(snapshot).mockResolvedValueOnce({...snapshot,revision_id:'new',description:'Testo già aggiornato'});
 f.publish.mockResolvedValue({type:'stale'});
 render(<OrganizationCanonicalDescription {...scope} accountId={accountId}/>);
 const editor=await screen.findByLabelText('Testo della scheda');
 fireEvent.change(editor,{target:{value:'Mio testo non salvato'}});
 fireEvent.click(screen.getByRole('button',{name:'Pubblica'}));
 await screen.findByText(/Il tuo testo è intatto/);
 fireEvent.click(screen.getByRole('button',{name:'Aggiorna stato e versione'}));
 await screen.findByText(/Versione attuale aggiornata/);
 expect((screen.getByLabelText('Testo della scheda') as HTMLTextAreaElement).value).toBe('Mio testo non salvato');
});
