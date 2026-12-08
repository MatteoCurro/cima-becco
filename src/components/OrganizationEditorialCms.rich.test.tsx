// @vitest-environment jsdom
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {OrganizationEditorialCms} from './OrganizationEditorialCms';
import {descriptionFromEditor} from '../lib/cmsRichDescription';
const f=vi.hoisted(()=>({targets:vi.fn(),entry:vi.fn(),history:vi.fn(),save:vi.fn()}));
vi.mock('../lib/editorialCms',async load=>({...await load<typeof import('../lib/editorialCms')>(),pageTargets:f.targets,getEntry:f.entry,listRevisions:f.history,saveRevision:f.save}));
vi.mock('./OrganizationNewsBodyEditor',()=>({RichTextEditor:({body,onChange,disabled}:{body:unknown;onChange:(raw:unknown)=>void;disabled:boolean})=>
 <div><output data-testid="rich-body">{JSON.stringify(body)}</output>
  <button type="button" disabled={disabled} onClick={()=>onChange({type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Nuovo',marks:[{type:'bold'}]}]}]})}>Testo formattato</button>
  <button type="button" disabled={disabled} onClick={()=>onChange({type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'a'.repeat(2001)}]}]})}>Testo troppo lungo</button>
 </div>}));
const target={kind:'cai',atlas_id:'org:cai:sezione:1234',display_name:'CAI esempio',slug:'cai-esempio',active:true};
const recent={kind:'cai',atlas_id:target.atlas_id,revision_id:'v2',revision_no:2,content:{description:'Originale'},updated_at:'2026-01-03T11:00:00Z'};
beforeEach(()=>{
 vi.stubEnv('VITE_CMS_RICH_DESCRIPTION_ENABLED','true');
 f.targets.mockResolvedValue([target]);f.entry.mockResolvedValue(recent);f.history.mockResolvedValue([]);
});
afterEach(()=>{cleanup();vi.unstubAllEnvs();vi.resetAllMocks();window.history.replaceState(null,'','/');});
it('keeps form draft across panels, rejects invalid text, restores discard and saves a canonical rich document',async()=>{
 render(<OrganizationEditorialCms/>);
 fireEvent.click(await screen.findByRole('button',{name:'CAI esempio'}));
 expect((await screen.findByTestId('rich-body')).textContent).toContain('Originale');
 fireEvent.click(screen.getByRole('button',{name:'Testo formattato'}));
 fireEvent.click(screen.getByRole('button',{name:'Cronologia'}));
 fireEvent.click(screen.getByRole('button',{name:'Descrizione'}));
 const save=screen.getByRole('button',{name:'Salva nuova revisione'}) as HTMLButtonElement;
 fireEvent.click(screen.getByRole('button',{name:'Testo troppo lungo'}));
 await screen.findByText(/supera la lunghezza massima/);
 expect(save.disabled).toBe(true);
 expect(f.save).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole('button',{name:'Scarta modifiche locali'}));
 expect((await screen.findByTestId('rich-body')).textContent).toContain('Originale');
 fireEvent.click(screen.getByRole('button',{name:'Testo formattato'}));
 const rich=descriptionFromEditor({type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Nuovo',marks:[{type:'bold'}]}]}]});
 const content={description:'Nuovo',description_v1:rich.document};
 f.save.mockResolvedValue({...recent,revision_id:'v3',revision_no:3,content});
 fireEvent.click(screen.getByRole('button',{name:'Salva nuova revisione'}));
 await screen.findByText('Revisione salvata nel CMS.');
 expect(f.save).toHaveBeenCalledExactlyOnceWith(target,'v2',content);
});
