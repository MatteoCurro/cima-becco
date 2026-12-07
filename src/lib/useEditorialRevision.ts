import { useEffect, useRef, useState } from 'react';
import { differences, getEntry, listRevisions, restoreRevision, saveRevision,
  type EditorialContent, type Entry, type FieldKey, type Revision, type Target } from './editorialCms';

/** One revision controller per selected, authorized target. UI panels do not
 * own separate drafts. The expected revision is always enforced by the RPC. */
export function useEditorialRevision(target: Target, prepareDraft?: (draft: EditorialContent, saved: EditorialContent) => EditorialContent) {
  const [entry, setEntry] = useState<Entry | null | undefined>(undefined);
  const [draft, setDraft] = useState<EditorialContent>({});
  const [revisions, setRevisions] = useState<Revision[]>([]);
  const [pending, setPending] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [message, setMessage] = useState('');
  const lock = useRef(false);
  const historyRequest = useRef(0);

  useEffect(() => {
    let current = true;
    Promise.all([getEntry(target), listRevisions(target)]).then(([row, history]) => {
      if (!current) return;
      setEntry(row);
      setDraft(row?.content ?? {});
      setRevisions(history);
      setLoadError(false);
    }).catch(() => {
      if (current) setLoadError(true);
    });
    return () => { current = false; historyRequest.current++; };
  }, [target, attempt]);

  const dirty = differences(target.kind, entry?.content ?? {}, draft).length > 0;
  useEffect(() => {
    if (!dirty && !pending) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, pending]);

  function setExternalBusy(busy: boolean) {
    lock.current = busy;
    setPending(busy);
  }
  function changeField(key: FieldKey, value: string) {
    if (!lock.current) setDraft(current => ({ ...current, [key]: value }));
  }
  function discard() {
    if (lock.current || entry === undefined) return;
    setDraft(entry?.content ?? {});
    setMessage('Modifiche locali scartate. La versione salvata non è cambiata.');
  }
  function retryLoad() {
    if (entry !== undefined || lock.current) return;
    setLoadError(false);
    setAttempt(value => value + 1);
  }
  async function refreshHistory(success: string) {
    const request = ++historyRequest.current;
    try {
      const history = await listRevisions(target);
      if (request === historyRequest.current) setRevisions(history);
    } catch {
      if (request === historyRequest.current)
        setMessage(success + ' Riapri la scheda per aggiornare la cronologia.');
    }
  }
  function acceptEntry(row: Entry, success: string) {
    setEntry(row);
    setDraft(row.content);
    setMessage(success);
    return refreshHistory(success);
  }
  async function commit(revision?: Revision, confirmed = false) {
    if (lock.current || entry === undefined) return false;
    if (revision ? (!entry || dirty || !confirmed || revision.id === entry.revision_id ||
      !differences(target.kind, entry.content, revision.content).length) : !dirty) return false;
    setExternalBusy(true);
    setMessage('');
    try {
      const row = revision && entry
        ? await restoreRevision(target, entry.revision_id, revision.id)
        : await saveRevision(target, entry?.revision_id ?? null, prepareDraft?.(draft, entry?.content ?? {}) ?? draft);
      await acceptEntry(row, revision ? 'Ripristinata come nuova revisione.' : 'Revisione salvata nel CMS.');
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Operazione non riuscita.');
      return false;
    } finally { setExternalBusy(false); }
  }
  function adopt(row: Entry) {
    void acceptEntry(row, 'Proposta adottata come revisione privata.');
  }

  return { entry, draft, revisions, dirty, pending, loadError, message, retryLoad,
    changeField, discard, save: () => commit(), restore: (revision: Revision, confirmed: boolean) => commit(revision, confirmed),
    adopt, setExternalBusy };
}
