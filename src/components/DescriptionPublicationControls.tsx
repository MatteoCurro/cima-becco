import { useEffect, useRef, useState } from 'react';
import {isShelterEditorialKind} from '../lib/shelterEditorial';
import type { Entry, Target } from '../lib/editorialCms';
import { changeDescriptionPublication, getDescriptionPublication, type PublicationAction, type PublicationState } from '../lib/descriptionPublication';

import { changeContactsPublication, getContactsPublication, readContacts, type ContactsPublication } from '../lib/orgContactsPublication';

export function DescriptionPublicationControls({target, entry, dirty, contacts=false, busy = false, onBusyChange}: {
  target: Target; entry: Entry | null; dirty: boolean; contacts?: boolean; busy?: boolean; onBusyChange?: (busy: boolean) => void;
}) {
  const shelter = !contacts && isShelterEditorialKind(target.kind);
  const heading = contacts ? 'Pubblicazione recapiti' : shelter ? 'Pubblicazione contenuto' : 'Pubblicazione descrizione';
  const [state, setState] = useState<PublicationState | ContactsPublication>();
  const [operation, setOperation] = useState<{action: PublicationAction; draft: string; version: number; revisionNo: number}>();
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  const [blocked, setBlocked] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    void (contacts ? getContactsPublication : getDescriptionPublication)(target, controller.signal).then(result => {
      if (!controller.signal.aborted) setState(result);
    }).catch(() => {
      if (!controller.signal.aborted) setNotice('Gestione della pubblicazione non disponibile.');
    });
    return () => controller.abort();
  }, [target, contacts]);

  const values = contacts ? readContacts({website_url: entry?.content.website_url ?? null, contact_phone: entry?.content.contact_phone ?? null}) : null;
  const hasText = contacts ? Boolean(values?.website_url || values?.contact_phone) : Boolean(entry?.content.description?.trim() || (shelter && entry?.content.website_url?.trim()));
  const sameContacts = Boolean(contacts && state && 'contact_phone' in state && values &&
    values.website_url === state.website_url && values.contact_phone === state.contact_phone);
  const canPublish = Boolean(state && entry && hasText && !dirty && !busy && !blocked && !pending &&
    !sameContacts && state.published_revision_id !== entry.revision_id);
  const canWithdraw = Boolean(state?.published_revision_id && entry && !busy && !blocked && !pending);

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
    onBusyChange?.(true);
    setNotice('');
    try {
      const confirmed = await (contacts ? changeContactsPublication : changeDescriptionPublication)(target, operation.action, operation.draft, operation.version);
      setState(confirmed);
      setNotice(contacts ? (operation.action === 'publish' ? 'Recapiti pubblicati.' : 'Recapiti ritirati. Il sito torna a mostrare quelli dell’Atlante.') : shelter ? (operation.action === 'publish' ? 'Contenuto pubblicato.' : 'Contenuto ritirato. La scheda torna ai dati dell’Atlante.') : operation.action === 'publish' ? 'Descrizione pubblicata.' : 'Descrizione ritirata. Ai nuovi caricamenti torna quella dell’Atlante.');
    } catch (error) {
      setBlocked(true);
      setNotice(error instanceof Error ? error.message : 'Operazione non confermata. Riapri la scheda prima di riprovare.');
    } finally { inFlight.current = false; setPending(false); setOperation(undefined); onBusyChange?.(false); }
  }

  return <section className="cb-editorial-publication" aria-label={heading}>
    <h4>{heading}</h4>
    <p>{!state ? (notice ? 'Stato pubblico non confermato.' : 'Verifica dello stato pubblico…') : 'contact_phone' in state
      ? (state.published_revision_id ? 'Il sito mostra i recapiti pubblicati. Gli altri dati restano invariati.' : 'Nessun recapito editoriale pubblicato. Il sito usa quelli dell’Atlante.')
      : state.published_revision_no === null
        ? shelter ? 'La scheda usa i dati originali dell’Atlante.' : 'Nessuna descrizione editoriale pubblicata. Il sito usa il testo originale dell’Atlante.'
        : shelter ? 'Il contenuto è visibile sulla scheda.' : 'Il sito mostra la revisione ' + state.published_revision_no + '. Le altre revisioni restano private.'}</p>
    {contacts && state && 'contact_phone' in state && state.published_revision_id && <p>Online: {[state.website_url, state.contact_phone].filter(Boolean).join(' · ')}</p>}
    {notice && <p role="status">{notice}</p>}
    {contacts && entry && !values && <p>Correggi il sito o il telefono prima di pubblicare.</p>}
    {dirty && <p>Salva la bozza prima di pubblicarla.</p>}
    {!operation && <>
      <button className="btn btn-accent" type="button" disabled={!canPublish} onClick={() => choose('publish')}>{contacts ? 'Pubblica recapiti' : 'Pubblica'}</button>{' '}
      <button className="btn btn-light" type="button" disabled={!canWithdraw} onClick={() => choose('withdraw')}>{contacts ? 'Ritira recapiti' : 'Ritira'}</button>
    </>}
    {operation && <div role="group" aria-label={contacts ? 'Conferma pubblicazione recapiti' : 'Conferma pubblicazione descrizione'}>
      <p>{contacts ? (operation.action === 'publish' ? 'Pubblicare solo il sito e il telefono istituzionali di questa revisione?' : 'Ritirare i recapiti editoriali? La cronologia resta intatta.') : shelter ? (operation.action === 'publish' ? 'Conferma: pubblicare la descrizione e il sito ufficiale salvati?' : 'Conferma: tornare ai dati originali dell’Atlante? La cronologia resta intatta.') : operation.action === 'publish' ? 'Conferma: rendere pubblica solo la descrizione della revisione ' + operation.revisionNo + '? Non inserire dati personali o note riservate.'
        : 'Conferma: rimuovere la descrizione editoriale dal sito? La cronologia resta intatta.'}</p>
      {!confirmedTarget && !pending && <p>La revisione è cambiata. Annulla e controlla la nuova versione prima di confermare.</p>}
      <button className="btn btn-accent" type="button" disabled={!confirmedTarget}
        onClick={() => void commit()}>{operation.action === 'publish' ? 'Conferma pubblicazione' : 'Conferma ritiro'}</button>{' '}
      <button className="btn btn-light" type="button" disabled={pending} onClick={() => setOperation(undefined)}>Annulla</button>
    </div>}
  </section>;
}
