import { useEffect, useRef, useState } from 'react';
import {atlasV2PreviewEnabled,atlasV2PreviewReadOnly,atlasV2PrivateWriteEnabled,readAtlasV2Candidate,candidateBase,mergeLegacy,readAtlasFields,attachAtlasFields,saveAtlasFields,type AtlasFieldSpec,type AtlasObservedField,type Candidate} from './atlasV2Cms';
import {descriptionFromEditor} from './cmsRichDescription';
import { differences, getEntry, listRevisions, restoreRevision, saveRevision,normalizeContent,
  type EditorialContent, type Entry, type FieldKey, type Revision, type RevisionTarget } from './editorialCms';

/** One revision controller per selected, authorized target. UI panels do not
 * own separate drafts. The expected revision is always enforced by the RPC. */
export function useEditorialRevision(target: RevisionTarget) {
  const [entry, setEntry] = useState<Entry | null | undefined>(undefined);
  const [candidate,setCandidate]=useState<Candidate|null>(null);
  const [fieldSpecs,setFieldSpecs]=useState<AtlasFieldSpec[]>([]);
  const [fieldInventory,setFieldInventory]=useState<AtlasObservedField[]>([]);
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
    Promise.all([getEntry(target), listRevisions(target),atlasV2PreviewEnabled()?readAtlasV2Candidate(target):Promise.resolve(null),atlasV2PreviewEnabled()?readAtlasFields(target):Promise.resolve(null)]).then(([row, history, source, fields]) => {
      if (!current) return;
      const augmented=row&&fields?attachAtlasFields(row,fields):row;
      setEntry(augmented);
      setCandidate(source);
      setFieldSpecs(fields?.specs??[]);
      setFieldInventory(fields?.inventory??[]);
      const initial=candidateBase(source,target);
      setBase(initial);
      setDraft(mergeLegacy(initial,augmented?.content));
      setRevisions(fields?history.map(r=>attachAtlasFields(r,fields)):history);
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
    if (!(atlasV2PreviewEnabled()&&atlasV2PreviewReadOnly()&&!atlasV2PrivateWriteEnabled(candidate))&&!lock.current) setDraft(current => {
      const next={...current,[key]:value};
      if(key==='description')delete next.description_v1;
      return next;
    });
  }
  function changeAtlasField(key:string,value:string|number|boolean|null|undefined){
    if(lock.current||(atlasV2PreviewEnabled()&&atlasV2PreviewReadOnly()&&!atlasV2PrivateWriteEnabled(candidate)))return;
    setDraft(current=>{const fields={...current.atlas_fields};if(value===undefined)delete fields[key];else fields[key]=value;return {...current,atlas_fields:fields};});
  }
  function changeRichDescription(raw:unknown){
    if(lock.current||(atlasV2PreviewEnabled()&&atlasV2PreviewReadOnly()&&!atlasV2PrivateWriteEnabled(candidate)))return;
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
      const [history,fields]=await Promise.all([listRevisions(target),candidate?readAtlasFields(target):Promise.resolve(null)]);
      if (request === historyRequest.current) setRevisions(fields?history.map(r=>attachAtlasFields(r,fields)):history);
    } catch {
      if (request === historyRequest.current)
        setMessage(success + ' Riapri la scheda per aggiornare la cronologia.');
    }
  }
  async function acceptEntry(row: Entry, success: string) {
    if(candidate&&!row.content.atlas_fields){const fields=await readAtlasFields(target);row=attachAtlasFields(row,fields);}
    setEntry(row);
    setDraft(mergeLegacy(base,row.content));
    setRichProblem('');setEditorEpoch(n=>n+1);
    setMessage(success);
    return refreshHistory(success);
  }
  async function commit(revision?: Revision, confirmed = false) {
    if (atlasV2PreviewEnabled()&&atlasV2PreviewReadOnly()&&!atlasV2PrivateWriteEnabled(candidate)) {setMessage('Anteprima di consultazione: nessun salvataggio effettuato.');return false;}
    if (lock.current || entry === undefined || richProblem) return false;
    if (revision ? (!entry || dirty || !confirmed || revision.id === entry.revision_id ||
      !differences(target.kind, entry.content, revision.content).length) : !dirty) return false;
    setExternalBusy(true);
    setMessage('');
    try {
      const row = revision && entry
        ? await restoreRevision(target, entry.revision_id, revision.id)
        : candidate?await saveAtlasFields(target,entry?.revision_id??null,
          differences(target.kind,mergeLegacy(base,entry?.content),draft).some(d=>!d.key.startsWith('atlas:'))?normalizeContent(target.kind,draft):entry?.content??{},
          draft.atlas_fields??{})
        : await saveRevision(target, entry?.revision_id ?? null, draft);
      await acceptEntry(row, revision ? 'Ripristinata come nuova revisione.' : 'Revisione salvata nel CMS.');
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Operazione non riuscita.');
      return false;
    } finally { setExternalBusy(false); }
  }
  function adopt(row: Entry) {
    void acceptEntry(row, 'Proposta adottata come revisione privata.').catch(()=>setMessage('Revisione salvata: riapri la scheda per aggiornare i dati.'));
  }

  return { candidate, fieldSpecs, fieldInventory, changeAtlasField, entry, draft, revisions, dirty, pending, loadError, message, retryLoad,
    changeField, changeRichDescription, richProblem, editorEpoch, discard, save: () => commit(), restore: (revision: Revision, confirmed: boolean) => commit(revision, confirmed),
    adopt, setExternalBusy };
}
