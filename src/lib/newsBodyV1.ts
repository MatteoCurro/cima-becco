import {fromTiptapEditorContent,parseEditorContent,type EditorContentV1,type EditorContentText} from './editorContent';

function requireTextOnly(value:EditorContentV1):EditorContentV1 {
  if(value.body.content.some(node=>node.type==='mediaRef'))throw Error('Le immagini nel testo non sono ancora disponibili.');
  return value;
}
export function readNewsBodyV1(input:unknown) { return requireTextOnly(parseEditorContent(input)); }
export function fromNewsEditor(input:unknown) { return requireTextOnly(fromTiptapEditorContent(input)); }
export function emptyNewsBodyV1():EditorContentV1 {
 return {version:1,body:{type:'doc',content:[{type:'paragraph'}]}};
}
export function plainNewsBodyV1(input:unknown):string {
 const text=(nodes:EditorContentText[]|undefined)=>nodes?.map(x=>x.text).join('')??'';
 return readNewsBodyV1(input).body.content.map(block=>{
  if(block.type==='paragraph'||block.type==='heading')return text(block.content);
  if(block.type==='orderedList'||block.type==='bulletList')
    return block.content.map(i=>i.content.map(p=>text(p.content)).join('\n')).join('\n');
  return '';
 }).join('\n').trim();
}
