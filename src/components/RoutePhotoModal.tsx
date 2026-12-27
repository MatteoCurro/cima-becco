import { useEffect, useMemo, useState, type ChangeEvent } from 'react';
import type { Route } from '../types';
import { haversineM } from '../lib/elevation';
import { nearestPointOnRoute } from '../lib/routes';
import { locate, locationProblemText } from '../lib/geolocation';
import { errorText, submitRoutePhoto, type RoutePhoto } from '../lib/api';
import { useAuthUser } from '../lib/auth';
import { CreditChips } from './CreditChips';
import { LocateIcon } from './icons';
import { Modal } from './Modal';
import { useUnits } from './UnitsContext';
import { TrackPhotoLocationPicker } from './TrackPhotoLocationPicker';

/** What "Use my location" found: placed on the route, or why not. */
type LocateNote = { tone: 'ok' | 'warn'; text: string };

/** Phones and tablets: offer the camera directly, not just the photo library. */
const TOUCH = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;

/**
 * Pin a photo or a hazard to a point along a route. "Use my location" snaps
 * it to the route point nearest the runner; otherwise the point is picked
 * with a slider over the route's distance — the map dot follows it — starting
 * from wherever you last hovered the elevation profile.
 */
export function RoutePhotoModal({ route, startIndex, onPreviewIndex, onClose, onAdded }: { route: Route; startIndex: number; onPreviewIndex: (index: number | null) => void; onClose: () => void; onAdded: (photo: RoutePhoto) => void }) {
  const units = useUnits();
  const pickerRoutes = useMemo(() => [route], [route]);
  const [index, setIndex] = useState(startIndex);
  const [kind, setKind] = useState<'photo' | 'hazard'>('photo');
  const [caption, setCaption] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const user = useAuthUser();
  const [anonymous, setAnonymous] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [locateNote, setLocateNote] = useState<LocateNote | null>(null);

  const distances = useMemo(() => {
    const out = [0];
    const pts = route.coordinates;
    for (let i = 1; i < pts.length; i++) out.push(out[i - 1] + haversineM(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]));
    return out;
  }, [route.coordinates]);

  useEffect(() => {
    onPreviewIndex(index);
  }, [index, onPreviewIndex]);
  useEffect(() => () => onPreviewIndex(null), [onPreviewIndex]);
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0];
    if (!picked) return;
    setFile(picked);
    setPreview(URL.createObjectURL(picked));
  };

  // The position never leaves the browser: only the route point it snaps to is sent.
  const locateMe = () => {
    setLocating(true);
    setLocateNote(null);
    locate(
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 },
      (here) => {
        setLocating(false);
        const hit = nearestPointOnRoute(route, here.lng, here.lat);
        if (hit.onRoute) {
          setIndex(hit.index);
          setLocateNote({ tone: 'ok', text: `Posizione aggiunta a ${units.distance(distances[hit.index])} lungo il percorso.` });
        } else {
          setLocateNote({ tone: 'warn', text: `Sei a ${units.distance(hit.distanceM)} dalla traccia. Scegli il punto con il cursore.` });
        }
      },
      (problem) => {
        setLocating(false);
        const text = locationProblemText(problem, 'Posizione non disponibile. Abilitala nel browser oppure scegli il punto con il cursore.');
        setLocateNote({
          tone: 'warn',
          text: problem === 'denied' ? text : `${text} ${problem === 'unsupported' ? 'Scegli il punto con il cursore.' : 'Riprova oppure scegli il punto con il cursore.'}`,
        });
      },
    );
  };

  const send = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    const [lng, lat] = route.coordinates[index];
    try {
      onAdded(await submitRoutePhoto({ routeSlug: route.slug, lng, lat, kind, caption, file, author: user && !anonymous ? user.username : '' }));
      setDone(true);
    } catch (err) {
      setError(`Caricamento non riuscito: ${errorText(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const point = route.coordinates[index];
  return (
    <Modal
      title={`Aggiungi a ${route.name}`}
      onClose={onClose}
      footer={done ? (
        <button type="button" className="btn btn-dark" onClick={onClose}>Fine</button>
      ) : (
        <button type="button" className="btn btn-accent" disabled={!file || busy} onClick={() => void send()}>
          {busy ? 'Caricamento…' : kind === 'hazard' ? 'Segnala un problema' : 'Aggiungi foto'}
        </button>
      )}
    >
      {done ? (
        <p className="review-thanks">Contributo aggiunto al percorso.</p>
      ) : (
        <div className="photo-form">
          <div className="chip-row" role="radiogroup" aria-label="Tipo di contributo">
            <button type="button" role="radio" aria-checked={kind === 'photo'} className={`chip${kind === 'photo' ? ' on' : ''}`} onClick={() => setKind('photo')}>Foto</button>
            <button type="button" role="radio" aria-checked={kind === 'hazard'} className={`chip${kind === 'hazard' ? ' on' : ''}`} onClick={() => setKind('hazard')}>Problema</button>
          </div>
          <div className="route-photo-where">
            <button type="button" className="btn btn-light btn-sm route-photo-locate" disabled={locating} onClick={locateMe}>
              <LocateIcon size={16} />
              {locating ? 'Ricerca posizione…' : 'Usa la mia posizione'}
            </button>
            {locateNote && <p className={`route-photo-locate-note ${locateNote.tone}`} role="status">{locateNote.text}</p>}
            <TrackPhotoLocationPicker routes={pickerRoutes} value={{segment:0,point:index}} confirmed onChange={selection=>setIndex(selection.point)}/>
            <p className="photo-note">Posizione: {units.distance(distances[index])}{route.elevationAvailable!==false&&` · ${units.height(point[2])}`}</p>
          </div>
          <label className="photo-upload">
            {preview ? <img src={preview} alt="" /> : <><strong>Scegli una foto</strong><span>{kind === 'hazard' ? 'Mostra il problema, ad esempio un albero caduto o un ostacolo.' : 'Un panorama, un bivio o un punto utile lungo il percorso.'}</span></>}
            <input type="file" accept="image/*" onChange={choose} />
          </label>
          {TOUCH && (
            <label className="btn btn-light btn-sm route-photo-camera">
              Scatta una foto
              <input type="file" accept="image/*" capture="environment" onChange={choose} />
            </label>
          )}
          <label className="field">
            <span>{kind === 'hazard' ? 'Che problema hai trovato?' : 'Didascalia (facoltativa)'}</span>
            <input value={caption} maxLength={280} onChange={(event) => setCaption(event.target.value)} placeholder={kind === 'hazard' ? 'Descrivi il problema' : 'Punto acqua al rifugio'} />
          </label>
          {user ? (
            <CreditChips username={user.username} anonymous={anonymous} onChange={setAnonymous} />
          ) : (
            <p className="photo-note">Il contributo sarà anonimo. Accedi per mostrare il tuo nome utente.</p>
          )}
          <p className="photo-note">Il contributo segue le <a href="#terms">regole del sito</a>; i contenuti segnalati possono essere nascosti. I dati di posizione vengono rimossi dal file.</p>
          {error && <p className="review-error">{error}</p>}
        </div>
      )}
    </Modal>
  );
}
