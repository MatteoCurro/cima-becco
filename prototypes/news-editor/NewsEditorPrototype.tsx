import {lazy,Suspense,useState} from 'react';
import {EditorContentView} from '../../src/lib/editorContentRender';
import {LEGACY,NEWS,readNewsSnapshot,saveFixtureNewsBody} from './fixtureBody';

const NewsBodyEditor=lazy(()=>import('./NewsBodyEditor'));

export function NewsEditorPrototype(){
 const [snapshot,setSnapshot]=useState(NEWS);
 const [mode,setMode]=useState<'read'|'edit'|'legacy'>('read');
 const [error,setError]=useState('');
 const current=readNewsSnapshot(mode==='legacy'?LEGACY:snapshot);
 return <main>
  <h1>Editor notizia: prototipo isolato</h1>
  <p>Nessun contenuto viene inviato o pubblicato.</p>
  {mode!=='edit'&&<nav aria-label="Bozze di esempio">
    <button type="button" onClick={()=>setMode('read')}>Notizia formattata</button>{' '}
    <button type="button" onClick={()=>setMode('legacy')}>Testo storico</button>
  </nav>}
  <article>
   <h2>{current.title}</h2>
   <p>Versione {current.revision}</p>
   {current.body.format==='legacy-text'
    ? <p style={{whiteSpace:'pre-wrap'}}>{current.body.text}</p>
    : mode==='edit'
      ? <Suspense fallback={<p role="status">Apertura editor…</p>}>
         <NewsBodyEditor key={current.revision} body={current.body.content.body} onCancel={()=>{setError('');setMode('read');}}
           onSave={body=>{try{
             const next=saveFixtureNewsBody(snapshot,body,current.revision);
             const reopened=readNewsSnapshot(JSON.parse(JSON.stringify(next)));
             setSnapshot(reopened);setError('');setMode('read');
           }catch (cause){setError(cause instanceof Error?cause.message:'Bozza non valida.');}}}/>
         {error&&<p role="alert">{error}</p>}
       </Suspense>
      : <>
        <EditorContentView value={current.body.content}/>
        <button type="button" onClick={()=>setMode('edit')}>Modifica corpo della notizia</button>
      </>}
  </article>
 </main>;
}
