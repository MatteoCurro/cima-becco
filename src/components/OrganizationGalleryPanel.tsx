import { useEffect, useState } from 'react';
import { SUPABASE_CONFIGURED, supabase } from '../lib/api';
import { invalidateGymGallery, type GymGalleryRevision } from '../lib/gymGalleryPresentation';
import { gymPhotoId, selectGymMedia, type GymPhotoPresentation, type GymMedia } from '../lib/gymMedia.mjs';
import './organizationGalleryPanel.css';

type GalleryResponse = { inventory: string[]; history: GymGalleryRevision[] };
const DEFAULT: GymPhotoPresentation = { cover_id: null, ordered_ids: [], hidden_ids: [] };
const BASE = import.meta.env.BASE_URL;

export function OrganizationGalleryPanel({ atlasId }: { atlasId: string }) {
  const [inventory, setInventory] = useState<GalleryResponse>();
  const [photos, setPhotos] = useState(new Map<string, GymMedia>());
  const [draft, setDraft] = useState(DEFAULT);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [retry, setRetry] = useState(0);
  const [restoreChoice, chooseRestore] = useState<GymGalleryRevision | 'default'>();

  useEffect(() => {
    if (!SUPABASE_CONFIGURED) return;
    let active = true;
    const controller = new AbortController();
    const load = async () => {
      const [catalogue, result] = await Promise.all([
        fetch(BASE + 'data/atlas/climbing-gyms-v1.json', { signal: controller.signal }).then(r => {
          if (!r.ok) throw new Error('Catalogo foto non disponibile.');
          return r.json() as Promise<{ gyms: { id: string; slug: string; media: GymMedia[] }[] }>;
        }),
        supabase.rpc('cima_gym_gallery_admin_get', { p_atlas_id: atlasId }).abortSignal(controller.signal),
      ]);
      if (!active) return;
      if (result.error) {
        setError(result.error.code === '42501' ? 'Solo un amministratore del sito può gestire la galleria.'
          : 'Gestione foto non disponibile.');
        return;
      }
      const payload = result.data as GalleryResponse;
      const gym = catalogue.gyms.find(row => row.id === atlasId);
      if (!gym || !Array.isArray(payload?.inventory) || !Array.isArray(payload?.history)) throw new Error('Inventario non disponibile.');
      const next = new Map<string, GymMedia>();
      const approved = new Set(payload.inventory);
      for (const item of selectGymMedia(gym.media, gym.slug, 'photo')) {
        const id = gymPhotoId(item, gym.slug);
        if (id && approved.has(id)) next.set(id, item);
      }
      if (next.size !== approved.size) throw new Error('Inventario in aggiornamento.');
      setPhotos(next);
      setInventory(payload);
      setDraft(payload.history[0] ?? DEFAULT);
    };
    void load().catch(() => { if (active) setError('Inventario non disponibile. Riprova.'); });
    return () => { active = false; controller.abort(); };
  }, [atlasId, retry]);

  const order = [...new Set([...draft.ordered_ids.filter(id => photos.has(id)), ...photos.keys()])];
  const move = (from: number, to: number) => {
    const next = order.slice();
    [next[from], next[to]] = [next[to], next[from]];
    setDraft({ ...draft, ordered_ids: next });
  };
  const save = async (restore?: string, reset = false) => {
    setWorking(true);
    setError('');
    setNotice('');
    const current = inventory?.history[0];
    const hidden = draft.hidden_ids.filter(id => photos.has(id));
    try {
      const result = await supabase.rpc('cima_gym_gallery_admin_save', {
        p_atlas_id: atlasId, p_expected_revision: current?.revision ?? null,
        p_cover_id: !reset && draft.cover_id && photos.has(draft.cover_id) ? draft.cover_id : null,
        p_ordered_ids: reset ? [] : order, p_hidden_ids: reset ? [] : hidden, p_restore_revision: restore ?? null,
      });
      if (result.error) {
        setError(result.error.code === 'PT409' ? 'La galleria è cambiata. Ricarica prima di salvare.'
          : 'Non è stato possibile salvare la galleria.');
        return;
      }
      invalidateGymGallery(atlasId);
      setNotice(restore || reset ? 'Versione ripristinata.' : 'Presentazione salvata.');
      setInventory(undefined);
      chooseRestore(undefined);
      setRetry(x => x + 1);
    } catch { setError('Non è stato possibile confermare il salvataggio. Ricarica prima di riprovare.'); }
    finally { setWorking(false); }
  };
  return <section className="cb-gallery-admin" aria-label="Presentazione foto">
    <h2>Foto della palestra</h2>
    <p>Gestisci le foto già autorizzate. Nascondere una foto la toglie dalla scheda e dall’indice, ma non elimina il file pubblico.</p>
    {!SUPABASE_CONFIGURED && <p>Gestione foto non disponibile.</p>}
    {error && <p role="alert">{error} <button type="button" onClick={() => {
      setError(''); setInventory(undefined); setRetry(x => x + 1);
    }}>Ricarica</button></p>}
    {notice && <p role="status">{notice}</p>}
    {SUPABASE_CONFIGURED && !inventory && !error && <p role="status">Caricamento delle foto autorizzate…</p>}
    {inventory && !photos.size && <p>Nessuna foto autorizzata da modificare.</p>}
    {inventory && !!photos.size && <>
      <ol className="cb-gallery-admin__list">
        {order.map((id, index) => {
          const photo = photos.get(id)!;
          const hidden = draft.hidden_ids.includes(id);
          const isCover = draft.cover_id === id;
          const label = photo.caption || 'Foto ' + (index + 1);
          return <li key={id}>
            <img src={BASE + photo.url.slice(1)} alt={label} loading="lazy" decoding="async" />
            <div><p>{label} · <a href={photo.source}>{photo.author}</a> · <a href={photo.licenseUrl}>{photo.license}</a></p>
              <div className="cb-gallery-admin__actions">
                <button type="button" disabled={working || index === 0} aria-label={'Sposta prima: ' + label} onClick={() => move(index, index - 1)}>Sposta prima</button>
                <button type="button" disabled={working || index === order.length - 1} aria-label={'Sposta dopo: ' + label} onClick={() => move(index, index + 1)}>Sposta dopo</button>
                <button type="button" disabled={working || hidden} aria-pressed={isCover} onClick={() => setDraft({ ...draft, cover_id: isCover ? null : id })}>{isCover ? 'Copertina scelta' : 'Usa come copertina'}</button>
                <button type="button" disabled={working} onClick={() => setDraft({ ...draft,
                  cover_id: !hidden && isCover ? null : draft.cover_id,
                  hidden_ids: hidden ? draft.hidden_ids.filter(x => x !== id) : [...draft.hidden_ids, id],
                })}>{hidden ? 'Mostra di nuovo' : 'Nascondi dalla galleria'}</button>
              </div>
            </div>
          </li>;
        })}
      </ol>
      <button type="button" disabled={working || !!error} onClick={() => void save()}>Salva presentazione</button>
    </>}
    {inventory && !!inventory.history.length && <button type="button" disabled={working || !!error}
      onClick={() => chooseRestore('default')}>Ripristina la presentazione originale</button>}
    {inventory && inventory.history.length > 1 && <details>
      <summary>Versioni precedenti</summary>
      <ul>{inventory.history.slice(1).map(row => <li key={row.revision}>
        <time dateTime={row.saved_at}>{new Date(row.saved_at).toLocaleString('it-IT')}</time>{' '}
        <button type="button" disabled={working || !!error} onClick={() => chooseRestore(row)}>Seleziona questa versione</button>
      </li>)}</ul>
    </details>}
    {restoreChoice && <div role="group" aria-label="Conferma ripristino">
      <p>{restoreChoice === 'default'
        ? 'Tutte le foto autorizzate tornano visibili nell’ordine originale.'
        : 'Questa versione ha ' + restoreChoice.hidden_ids.length + ' foto nascoste.'}{' '}
        Il ripristino viene salvato come nuova versione.</p>
      <button type="button" disabled={working || !!error} onClick={() => void (restoreChoice === 'default'
        ? save(undefined, true) : save(restoreChoice.revision))}>Conferma ripristino</button>{' '}
      <button type="button" onClick={() => chooseRestore(undefined)}>Annulla</button>
    </div>}
  </section>;
}
