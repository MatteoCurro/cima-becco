import { expect, it, vi } from 'vitest';
import { adapters,differences,normalizeContent,restoreRevision,saveRevision } from './editorialCms';
const f=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('./api',()=>({supabase:{rpc:f.rpc}}));
const target={kind:'gym' as const,atlas_id:'it-gym-0001',display_name:'Test',slug:'test',active:true};
it('keeps strict type-specific fields and null for cleared CMS overrides',()=>{
  expect(adapters.cai.fields).not.toContain('opening_hours_note');
  expect(adapters.gym.fields).toContain('opening_hours_note');
  expect(normalizeContent('cai',{description:'  Test  ',opening_hours_note:'non CAI'})).toEqual({description:'Test',website_url:null,contact_email:null,contact_phone:null});
  expect(()=>normalizeContent('gym',{website_url:'javascript:alert(1)'})).toThrow('HTTPS');
  expect(()=>normalizeContent('gym',{website_url:'https://test:secret@example.com'})).toThrow('HTTPS');
  expect(()=>normalizeContent('gym',{description:'a'.repeat(2001)})).toThrow('lunghezza');
});
it('compares edited and historical values including clearing a field',()=>{
  expect(differences('gym',{description:'Nuova',contact_email:'palestra@example.com'},{description:'Prima',contact_email:null})).toEqual([
    {key:'description',label:'Descrizione',before:'Nuova',after:'Prima'},
    {key:'contact_email',label:'Email pubblica',before:'palestra@example.com',after:''},
  ]);
});
it('sends expected revision on writes and reports a stale edit without retrying',async()=>{
  f.rpc.mockResolvedValueOnce({data:null,error:{code:'40001'}});
  await expect(saveRevision(target,'revision-current',{description:'Modificata'})).rejects.toThrow('altra sessione');
  expect(f.rpc).toHaveBeenLastCalledWith('cima_cms_save_revision',expect.objectContaining({p_expected_revision_id:'revision-current',p_atlas_id:target.atlas_id}));
});
it('restores by RPC with two distinct revision IDs and requires server receipt',async()=>{
  f.rpc.mockResolvedValueOnce({data:[],error:null});
  await expect(restoreRevision(target,'revision-current','revision-old')).rejects.toThrow('non ha confermato');
  expect(f.rpc).toHaveBeenLastCalledWith('cima_cms_restore_revision',{p_kind:'gym',p_atlas_id:target.atlas_id,p_expected_revision_id:'revision-current',p_revision_id:'revision-old'});
});
