import { useEffect, useRef, useState } from 'react';
import type { Entry, Target } from '../lib/editorialCms';
import { changeDescriptionPublication, getDescriptionPublication, type PublicationAction, type PublicationState } from '../lib/descriptionPublication';

export function DescriptionPublicationControls({target, entry, dirty}: {target: Target; entry: Entry | null; dirty: boolean}) {
  const [state, setState] = useState<PublicationState>();
  const [operation, setOperation] = useState<{action: PublicationAction; draft: string; version: number; revisionNo: number}>();
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  const [blocked, setBlocked] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    void getDescriptionPublication(target, controller.signal).then(result => {
      if (!controller.signal.aborted) setState(result);
    }).catch(() => {
      if (!controller.signal.aborted) setNotice('Gestione della pubblicazione non disponibile.');
    });
    return () => controller.abort();
  }, [target]);

  const hasText = Boolean(entry?.content.description?.trim());
  const canPublish = Boolean(state && entry && hasText && !dirty && !blocked && !pending &&
    state.published_revision_id !== entry.revision_id);
  const canWithdraw = Boolean(state?.published_revision_id && entry && !blocked && !pending);

  const confirmedTarget = Boolean(operation && operation.draft === entry?.revision_id &&
    operation.version === state?.publication_version &&
    (operation.action === 'publish' ? canPublish : canWithdraw));
  function choose(action: PublicationAction) {
    if (!entry || !state) return;
    setOperation({action, draft: entry.revision_id, version: state.publication_version, revisionNo: entry.revision_no});
  }

  async function commit() {
    if (!operation || !confirmedTarget || inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setNotice('');
    try {
      const confirmed = await changeDescriptionPublication(target, operation.action, operation.draft, operation.version);
      setState(confirmed);
      setNotice(operation.action === 'publish' ? 'Descrizione pubblicata.' : 'Descrizione ritirata. Ai nuovi caricamenti torna quella dell’Atlante.');
    } catch (error) {
      setBlocked(true);
      setNotice(error instanceof Error ? error.message : 'Operazione non confermata. Riapri la scheda prima di riprovare.');
    } finally { inFlight.current = false; setPending(false); setOperation(undefined); }
  }

  return <section className="cb-editorial-publication" aria-label="Pubblicazione descrizione">
    <h4>Pubblicazione descrizione</h4>
    <p>{!state ? (notice ? 'Stato pubblico non confermato.' : 'Verifica dello stato pubblico…') : state.published_revision_no === null
      ? 'Nessuna descrizione editoriale pubblicata. Il sito usa il testo originale dell’Atlante.'
      : 'Il sito mostra la revisione ' + state.published_revision_no + '. Le altre revisioni restano private.'}</p>
    {notice && <p role="status">{notice}</p>}
    {dirty && <p>Salva la bozza prima di pubblicarla.</p>}
    {!operation && <>
      <button className="btn btn-accent" type="button" disabled={!canPublish} onClick={() => choose('publish')}>Pubblica</button>{' '}
      <button className="btn btn-light" type="button" disabled={!canWithdraw} onClick={() => choose('withdraw')}>Ritira</button>
    </>}
    {operation && <div role="group" aria-label="Conferma pubblicazione descrizione">
      <p>{operation.action === 'publish' ? 'Conferma: rendere pubblica solo la descrizione della revisione ' + operation.revisionNo + '? Non inserire dati personali o note riservate.'
        : 'Conferma: rimuovere la descrizione editoriale dal sito? La cronologia resta intatta.'}</p>
      {!confirmedTarget && !pending && <p>La revisione è cambiata. Annulla e controlla la nuova versione prima di confermare.</p>}
      <button className="btn btn-accent" type="button" disabled={!confirmedTarget}
        onClick={() => void commit()}>{operation.action === 'publish' ? 'Conferma pubblicazione' : 'Conferma ritiro'}</button>{' '}
      <button className="btn btn-light" type="button" disabled={pending} onClick={() => setOperation(undefined)}>Annulla</button>
    </div>}
  </section>;
}
