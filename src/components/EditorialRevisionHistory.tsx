import { useState } from 'react';
import {EditorContentView} from '../lib/editorContentRender';
import { differences, type Entry, type Revision, type RevisionTarget } from '../lib/editorialCms';

/** Comparison and confirmation are UI-only; restoration stays in the revision controller. */
export function EditorialRevisionHistory({ target, entry, revisions, dirty, pending, onRestore,readOnly=false }: {
  target: RevisionTarget; entry: Entry | null; revisions: readonly Revision[]; dirty: boolean; pending: boolean;readOnly?:boolean;
  onRestore: (revision: Revision, confirmed: boolean) => Promise<boolean>;
}) {
  const [chosen, setChosen] = useState<Revision | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const diff = chosen ? differences(target.kind, entry?.content ?? {}, chosen.content) : [];
  return <>
    <h4>Cronologia</h4>
    {!revisions.length && <p>Nessuna revisione disponibile.</p>}
    <ol className="cb-editorial-catalog__list">{revisions.map(revision => <li key={revision.id}>
      <button className="btn btn-light" type="button" disabled={pending || revision.id === entry?.revision_id}
        onClick={() => { setChosen(revision); setConfirmed(false); }}>
        Revisione {revision.revision_no} · {new Date(revision.created_at).toLocaleString('it-IT')}
      </button>
      {revision.id === entry?.revision_id && <span> Corrente</span>}
      {revision.restored_from_id && <span> Ripristino</span>}
    </li>)}</ol>
    {chosen && <section aria-label="Confronto revisioni">
      <h4>Confronto: corrente e revisione {chosen.revision_no}</h4>
      {!diff.length && <p>Nessuna differenza nei campi di questa scheda.</p>}
      {diff.map(item => <div key={item.key}><h5>{item.label}</h5>
        <div className="cb-org-admin__cols">
          <div><strong>Corrente</strong>{item.key==='description_v1'?entry?.content.description_v1?<div className="cb-news-rich-body"><EditorContentView value={entry.content.description_v1}/></div>:<p>Testo semplice</p>:<pre>{item.before || 'Non compilato'}</pre>}</div>
          <div><strong>Revisione {chosen.revision_no}</strong>{item.key==='description_v1'?chosen.content.description_v1?<div className="cb-news-rich-body"><EditorContentView value={chosen.content.description_v1}/></div>:<p>Testo semplice</p>:<pre>{item.after || 'Non compilato'}</pre>}</div>
        </div>
      </div>)}
      {readOnly?<p>Sola consultazione. Ripristino disabilitato.</p>:dirty ? <p>Salva o scarta le modifiche locali prima di ripristinare.</p> : <form onSubmit={event => {
        event.preventDefault();
        if (!confirmed || pending || !diff.length) return;
        // A successful restore changes the entry ID; the parent remounts this view.
        void onRestore(chosen, confirmed);
      }}>
        <label><span><input type="checkbox" required checked={confirmed} disabled={pending}
          onChange={event => setConfirmed(event.target.checked)} /> Confermo. Il ripristino crea una nuova revisione, senza cancellare la cronologia.</span></label>
        <div className="cb-editorial-workspace__bar">
          <button className="btn btn-accent" type="submit" disabled={pending || !confirmed || !diff.length || !entry}>Ripristina questa revisione</button>
          <button className="btn btn-light" type="button" disabled={pending} onClick={() => { setChosen(null); setConfirmed(false); }}>Chiudi confronto</button>
        </div>
      </form>}
    </section>}
  </>;
}
