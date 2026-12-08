import { useEffect, useRef, useState } from 'react';
import {atlasV2PreviewEnabled,readAtlasV2Candidate,candidateBase,mergeLegacy,type Candidate} from './atlasV2Cms';
import {descriptionFromEditor} from './cmsRichDescription';
import { differences, getEntry, listRevisions, restoreRevision, saveRevision,
  type EditorialContent, type Entry, type FieldKey, type Revision, type RevisionTarget } from './editorialCms';

/** One revision controller per selected, authorized target. UI panels do not
 * own separate drafts. The expected revision is always enforced by the RPC. */
export function useEditorialRevision(target: RevisionTarget) {
  const [entry, setEntry] = useState<Entry | null | undefined>(undefined);
  const [candidate,setCandidate]=useState<Candidate|null>(null);
  const [base,setBase]=useState<EditorialContent>({});
  const [draft, setDraft] = useState<EditorialContent>({});
  const [revisions, setRevisions] = useState<Revision[]>([]);
  const [pending, setPending] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [message, setMessage] = useState('');
  const [richProblem,setRichProblem]=useState('');
  const [editorEpoch,setEditorEpoch]=useState(0);
  const lock = useRef(false);
  const historyRequest = useRef(0);

  useEffect(() => {
    let current = true;
    Promise.all([getEntry(target), listRevisions(target),atlasV2PreviewEnabled()?readAtlasV2Candidate(target):Promise.resolve(null)]).then(([row, history, source]) => {
      if (!current) return;
      setEntry(row);
      setCandidate(source);
      const initial=candidateBase(source,target);
      setBase(initial);
      setDraft(mergeLegacy(initial,row?.content));
      setRevisions(history);
      setLoadError(false);
    }).catch(() => {
      if (current) setLoadError(true);
    });
    return () => { current = false; historyRequest.current++; };
  }, [target, attempt]);

  const dirty = Boolean(richProblem)||differences(target.kind, mergeLegacy(base,entry?.content), draft).length > 0;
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
    if (!lock.current) setDraft(current => {
      const next={...current,[key]:value};
      if(key==='description')delete next.description_v1;
      return next;
    });
  }
  function changeRichDescription(raw:unknown){
    if(lock.current)return;
    try{
      const normalized=descriptionFromEditor(raw);
      setDraft(current=>{
        const next={...current,description:normalized.description};
        if(normalized.document)next.description_v1=normalized.document;
        else delete next.description_v1;
        return next;
      });
      setRichProblem('');
    }catch(error){setRichProblem(error instanceof Error?error.message:'Testo non valido.');}
  }
  function discard() {
    if (lock.current || entry === undefined) return;
    setDraft(mergeLegacy(base,entry?.content));
    setRichProblem('');setEditorEpoch(n=>n+1);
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
    setDraft(mergeLegacy(base,row.content));
    setRichProblem('');setEditorEpoch(n=>n+1);
    setMessage(success);
    return refreshHistory(success);
  }
  async function commit(revision?: Revision, confirmed = false) {
    if (lock.current || entry === undefined || richProblem) return false;
    if (revision ? (!entry || dirty || !confirmed || revision.id === entry.revision_id ||
      !differences(target.kind, entry.content, revision.content).length) : !dirty) return false;
    setExternalBusy(true);
    setMessage('');
    try {
      const row = revision && entry
        ? await restoreRevision(target, entry.revision_id, revision.id)
        : await saveRevision(target, entry?.revision_id ?? null, draft);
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

  return { candidate, entry, draft, revisions, dirty, pending, loadError, message, retryLoad,
    changeField, changeRichDescription, richProblem, editorEpoch, discard, save: () => commit(), restore: (revision: Revision, confirmed: boolean) => commit(revision, confirmed),
    adopt, setExternalBusy };
}
