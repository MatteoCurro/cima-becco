import {EditorContent,useEditor,useEditorState} from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import {useEffect,useState} from 'react';
import {isEditorContentLink,type EditorContentV1} from '../lib/editorContent';

const extensions=[StarterKit.configure({
 blockquote:false, code:false,codeBlock:false,strike:false,underline:false,
 horizontalRule:false,hardBreak:false,dropcursor:false,gapcursor:false,trailingNode:false,
 heading:{levels:[2,3]},link:{openOnClick:false,autolink:false,linkOnPaste:false,HTMLAttributes:{
   target:null,rel:null,class:null,
 },isAllowedUri:url=>isEditorContentLink(url)},
})];

export function RichTextEditor({body,onChange,disabled,label}:{body:EditorContentV1['body'];onChange:(body:unknown)=>void;disabled:boolean;label:string}){
 const editor=useEditor({extensions,content:body,immediatelyRender:false,shouldRerenderOnTransaction:false,
   editable:!disabled,enableContentCheck:true,onUpdate:({editor})=>onChange(editor.getJSON()),
   editorProps:{attributes:{class:'news-editor-body',role:'textbox','aria-label':label,'aria-multiline':'true'}}});
 const marks=useEditorState({editor,selector:({editor:e})=>e?{
  bold:e.isActive('bold'),italic:e.isActive('italic'),section:e.isActive('heading',{level:2}),
  list:e.isActive('bulletList'),link:e.isActive('link'),undo:e.can().undo(),redo:e.can().redo(),
 }:null});
 const [address,setAddress]=useState('');
 useEffect(()=>{editor?.setEditable(!disabled,false);},[editor,disabled]);
 if(!editor)return <p role="status">Caricamento editor…</p>;
 return <div className="news-editor">
  <div role="group" aria-label="Formattazione">
   <button type="button" disabled={disabled} aria-pressed={marks?.bold??false} onClick={()=>editor.chain().focus().toggleBold().run()}>Grassetto</button>
   <button type="button" disabled={disabled} aria-pressed={marks?.italic??false} onClick={()=>editor.chain().focus().toggleItalic().run()}>Corsivo</button>
   <button type="button" disabled={disabled} aria-pressed={marks?.section??false} onClick={()=>editor.chain().focus().toggleHeading({level:2}).run()}>Titolo</button>
   <button type="button" disabled={disabled} aria-pressed={marks?.list??false} onClick={()=>editor.chain().focus().toggleBulletList().run()}>Elenco</button>
   <button type="button" disabled={disabled || !marks?.undo} onClick={()=>editor.chain().focus().undo().run()}>Annulla modifica</button>
   <button type="button" disabled={disabled || !marks?.redo} onClick={()=>editor.chain().focus().redo().run()}>Ripeti</button>
  </div>
  <EditorContent editor={editor}/>
  <details className="news-editor__links">
   <summary>Inserisci o modifica un link</summary>
   <div role="group" aria-label="Collegamenti">
   <label>Indirizzo del link<input value={address} disabled={disabled} onChange={e=>setAddress(e.target.value)} placeholder="https://… oppure /scheda/"/></label>
   <button type="button" disabled={disabled || !isEditorContentLink(address)} onClick={()=>{
     if(editor.chain().focus().setLink({href:address}).run())setAddress('');
   }}>Applica link</button>
   <button type="button" disabled={disabled || !marks?.link} onClick={()=>editor.chain().focus().extendMarkRange('link').unsetLink().run()}>Rimuovi link</button>
   </div>
  </details>
 </div>;
}

export default function NewsBodyEditor(props:{body:EditorContentV1['body'];onChange:(body:unknown)=>void;disabled:boolean}){
 return <RichTextEditor {...props} label="Testo della notizia"/>;
}
