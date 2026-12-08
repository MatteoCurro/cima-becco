import {expect,it} from 'vitest';
import {descriptionEditorBody,descriptionFromEditor,normalizeDescriptionDocument} from './cmsRichDescription';
import {differences,normalizeContent} from './editorialCms';

it('converts legacy descriptions without interpreting HTML and persists canonical formatting',()=>{
 const body=descriptionEditorBody('Prima riga\nSeconda riga');
 expect(descriptionFromEditor(body).description).toBe('Prima riga\nSeconda riga');
 const rich=descriptionFromEditor({type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Testo',marks:[{type:'bold'}]}]}]});
 expect(normalizeContent('refuge',{description:rich.description,description_v1:rich.document})).toEqual({description:'Testo',website_url:null,description_v1:rich.document});
 expect(differences('cai',{description:'Testo'},{description:'Testo',description_v1:rich.document}).map(row=>row.key)).toEqual(['description_v1']);
 expect(()=>normalizeContent('cai',{description:'Altro',description_v1:rich.document})).toThrow('non coincidono');
});
it('rejects unsafe URLs, excessive text and unapproved embedded media',()=>{
 expect(()=>descriptionFromEditor({type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'clicca',marks:[{type:'link',attrs:{href:'javascript:alert(1)'}}]}]}]})).toThrow();
 expect(()=>normalizeDescriptionDocument({version:1,body:{type:'doc',content:[{type:'mediaRef',attrs:{mediaId:'private'}}]}})).toThrow();
 expect(()=>descriptionFromEditor({type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'a'.repeat(2001)}]}]})).toThrow('lunghezza');
});
