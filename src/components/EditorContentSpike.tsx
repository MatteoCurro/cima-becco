import {useState} from 'react';
import {fromTiptapEditorContent,type EditorContentV1,type EditorContentBlock} from '../lib/editorContent';
import {EditorContentView} from '../lib/editorContentRender';

// Standalone, memory-only contract demo, not Tiptap UI. Never mount in an existing workflow.
export function EditorContentSpike() {
  const [title,setTitle] = useState('');
  const [text,setText] = useState('');
  const [type,setType] = useState<'news'|'course'>('news');
  const [places,setPlaces] = useState('');
  const [saved,setSaved] = useState<
    | {type:'news'; body:EditorContentV1}
    | {type:'course'; body:EditorContentV1; placesAvailable:number | null}
  >();
  const [error,setError] = useState(false);
  return <section aria-label="Prova del contratto editoriale">
    <form onSubmit={event => {
      event.preventDefault();
      try {
        const blocks: EditorContentBlock[] = title.trim()
          ? [{type:'heading',attrs:{level:2},content:[{type:'text',text:title.trim()}]}] : [];
        if (text.trim()) blocks.push({type:'paragraph',content:[{type:'text',text:text.trim()}]});
        const body = fromTiptapEditorContent({type:'doc',content:blocks});
        const seats = places.trim() && /^\d+$/.test(places) ? Number(places) : null;
        if (type === 'course' && ((places.trim() && seats === null) || (seats !== null && !Number.isSafeInteger(seats))))
          throw Error('Posti non validi');
        setSaved(type === 'course' ? {type,body,placesAvailable:seats} : {type,body});
        setError(false);
      } catch { setError(true); }
    }}>
      <label>Tipo <select value={type} onChange={event => setType(event.target.value === 'course' ? 'course' : 'news')}>
        <option value="news">Notizia</option><option value="course">Corso</option>
      </select></label>
      <label>Titolo di sezione <input value={title} onChange={event => setTitle(event.target.value)} /></label>
      <label>Paragrafo <textarea value={text} onChange={event => setText(event.target.value)} /></label>
      {type === 'course' && <label>Posti disponibili <input type="number" min="0" max="99999"
        value={places} onChange={event => setPlaces(event.target.value)} /></label>}
      <button type="submit">Salva prova</button>
    </form>
    {error && <p role="alert">Dati non validi. Nessun salvataggio.</p>}
    {saved && <section aria-label="Anteprima salvata">
      {saved.type === 'course' && <p>Posti disponibili: {saved.placesAvailable ?? 'non indicati'}</p>}
      <EditorContentView value={saved.body} />
    </section>}
  </section>;
}
