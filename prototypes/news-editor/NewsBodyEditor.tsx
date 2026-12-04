import {Node} from '@tiptap/core';
import {EditorContent,useEditor,useEditorState} from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import {useState} from 'react';
import {isEditorContentLink,type EditorContentV1} from '../../src/lib/editorContent';
import './newsEditor.css';

// Preserve previously validated references without editable remote URL or upload.
const MediaRef=Node.create({
 name:'mediaRef',group:'block',atom:true,isolating:true,
 addAttributes(){return {mediaId:{default:null,rendered:false}};},
 renderHTML(){return ['div',{'data-editor-media-ref':''},'Immagine approvata dalla scheda'];},
});
const extensions=[StarterKit.configure({
 blockquote:false, code:false,codeBlock:false,strike:false,underline:false,
 horizontalRule:false,hardBreak:false,dropcursor:false,gapcursor:false,trailingNode:false,
 heading:{levels:[2,3]},link:{openOnClick:false,autolink:false,linkOnPaste:false,HTMLAttributes:{
   target:null,rel:null,class:null,
 },isAllowedUri:url=>isEditorContentLink(url)},
}),MediaRef];

export default function NewsBodyEditor({body,onSave,onCancel}:{body:EditorContentV1['body'];onSave:(body:unknown)=>void;onCancel:()=>void}){
 const editor=useEditor({extensions,content:body,immediatelyRender:false,shouldRerenderOnTransaction:false,
   enableContentCheck:true,
   editorProps:{attributes:{class:'news-editor-body',role:'textbox','aria-label':'Testo della notizia','aria-multiline':'true'}}});
 const marks=useEditorState({editor,selector:({editor:e})=>e?{
  bold:e.isActive('bold'),italic:e.isActive('italic'),section:e.isActive('heading',{level:2}),
  list:e.isActive('bulletList'),link:e.isActive('link'),undo:e.can().undo(),redo:e.can().redo(),
 }:null});
 const [address,setAddress]=useState('');
 if(!editor)return <p role="status">Caricamento editor…</p>;
 return <div className="news-editor">
  <div role="group" aria-label="Formattazione">
   <button type="button" aria-pressed={marks?.bold??false} onClick={()=>editor.chain().focus().toggleBold().run()}>Grassetto</button>
   <button type="button" aria-pressed={marks?.italic??false} onClick={()=>editor.chain().focus().toggleItalic().run()}>Corsivo</button>
   <button type="button" aria-pressed={marks?.section??false} onClick={()=>editor.chain().focus().toggleHeading({level:2}).run()}>Titolo</button>
   <button type="button" aria-pressed={marks?.list??false} onClick={()=>editor.chain().focus().toggleBulletList().run()}>Elenco</button>
   <button type="button" disabled={!marks?.undo} onClick={()=>editor.chain().focus().undo().run()}>Annulla modifica</button>
   <button type="button" disabled={!marks?.redo} onClick={()=>editor.chain().focus().redo().run()}>Ripeti</button>
  </div>
  <EditorContent editor={editor}/>
  <div role="group" aria-label="Collegamenti">
   <label>Indirizzo del link<input value={address} onChange={e=>setAddress(e.target.value)} placeholder="https://… oppure /scheda/"/></label>
   <button type="button" disabled={!isEditorContentLink(address)} onClick={()=>{
     if(editor.chain().focus().setLink({href:address}).run())setAddress('');
   }}>Applica link</button>
   <button type="button" disabled={!marks?.link} onClick={()=>editor.chain().focus().extendMarkRange('link').unsetLink().run()}>Rimuovi link</button>
  </div>
  <button type="button" onClick={()=>onSave(editor.getJSON())}>Salva nella prova</button>{' '}
  <button type="button" onClick={onCancel}>Torna senza salvare</button>
 </div>;
}
