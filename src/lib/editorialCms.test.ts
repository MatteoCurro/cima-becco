import { expect, it, vi } from 'vitest';
import { adapters,differences,normalizeContent,restoreRevision,saveRevision } from './editorialCms';
const f=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('./api',()=>({supabase:{rpc:f.rpc}}));
const target={kind:'gym' as const,atlas_id:'it-gym-0001',display_name:'Test',slug:'test',active:true};
it('edits descriptions only and retains existing unedited contacts',()=>{
  expect(adapters.cai.fields).toEqual(['description']);
  expect(adapters.gym.fields).toEqual(['description']);
  expect(normalizeContent('gym',{description:'  Test  ',contact_email:'palestra@example.com'})).toEqual({description:'Test',contact_email:'palestra@example.com'});
  expect(normalizeContent('gym',{description:'   '})).toEqual({description:null});
  expect(()=>normalizeContent('gym',{description:'a'.repeat(2001)})).toThrow('lunghezza');
});
it('compares edited and historical values including clearing a field',()=>{
  expect(differences('gym',{description:'Nuova',contact_email:'palestra@example.com'},{description:'Prima',contact_email:null})).toEqual([
    {key:'description',label:'Descrizione',before:'Nuova',after:'Prima'},
    {key:'contact_email',label:'Email pubblica',before:'palestra@example.com',after:''},
  ]);
});
it('sends expected revision on writes and reports a stale edit without retrying',async()=>{
  f.rpc.mockResolvedValueOnce({data:null,error:{code:'PT409'}});
  await expect(saveRevision(target,'revision-current',{description:'Modificata'})).rejects.toThrow('altra sessione');
  expect(f.rpc).toHaveBeenLastCalledWith('cima_cms_save_revision',expect.objectContaining({p_expected_revision_id:'revision-current',p_atlas_id:target.atlas_id}));
});
it('restores by RPC with two distinct revision IDs and requires server receipt',async()=>{
  f.rpc.mockResolvedValueOnce({data:[],error:null});
  await expect(restoreRevision(target,'revision-current','revision-old')).rejects.toThrow('non ha confermato');
  expect(f.rpc).toHaveBeenLastCalledWith('cima_cms_restore_revision',{p_kind:'gym',p_atlas_id:target.atlas_id,p_expected_revision_id:'revision-current',p_revision_id:'revision-old'});
});

it('declares existing panel capabilities in one adapter registry', () => {
  expect(adapters.cai.panels.map(panel => panel.id)).toEqual(['scheda','cronologia','proposte','incarichi']);
  expect(adapters.gym.panels.map(panel => panel.id)).toEqual(['scheda','cronologia','proposte','foto','incarichi']);
  for (const kind of ['refuge','bivouac'] as const) {
    expect(adapters[kind].panels.map(panel => panel.id)).toEqual(['scheda','cronologia']);
    expect(adapters[kind].fields).toEqual(['description','website_url']);
  }
});
