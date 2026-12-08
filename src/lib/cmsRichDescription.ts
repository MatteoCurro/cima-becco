import {emptyNewsBodyV1,fromNewsEditor,plainNewsBodyV1,readNewsBodyV1} from './newsBodyV1';
import type {EditorContentV1} from './editorContent';

export const richDescriptionEnabled=()=>import.meta.env.VITE_CMS_RICH_DESCRIPTION_ENABLED==='true';
export const CMS_DESCRIPTION_MAX=2000;

/** Lossless text bridge for existing descriptions. No HTML conversion. */
export function descriptionEditorBody(text:string,stored?:EditorContentV1|null):EditorContentV1['body'] {
  if(stored){
    const checked=readNewsBodyV1(stored);
    if(plainNewsBodyV1(checked)!==text.trim())throw Error('Descrizione e formattazione non coincidono.');
    return checked.body;
  }
  if(!text)return emptyNewsBodyV1().body;
  const lines=text.replace(/\r\n/g,'\n').split('\n');
  if(lines.length>80||text.length>CMS_DESCRIPTION_MAX)throw Error('Il testo originale supera i limiti dell’editor visuale.');
  return readNewsBodyV1({version:1,body:{type:'doc',content:lines.map(line=>({type:'paragraph',...(line?{content:[{type:'text',text:line}]}:{})}))}}).body;
}
export function normalizeDescriptionDocument(raw:unknown) {
  const document=readNewsBodyV1(raw),description=plainNewsBodyV1(document);
  if(description.length>CMS_DESCRIPTION_MAX)throw Error('Descrizione: supera la lunghezza massima di 2000 caratteri.');
  if(/<\/?[a-z][^>]*>/i.test(description))throw Error('Il testo non può contenere codice HTML.');
  return {description,document:description?document:undefined};
}
export function descriptionFromEditor(raw:unknown) {
  return normalizeDescriptionDocument(fromNewsEditor(raw));
}
