import {useEffect,useRef,useState} from 'react';
import {isEditorialCoverRevision,makeEditorialCoverReview,type EditorialCoverAdapter} from '../lib/editorialMediaCover';
import type {EditorialMediaGym} from '../lib/editorialMedia';

export function EditorialMediaCoverReview({gym,adapter,localMediaBase,onCancel,onSaved,hasNext,onNext,visualChoices=false}: {
  gym: EditorialMediaGym;
  adapter: EditorialCoverAdapter;
  localMediaBase: string;
  hasNext: boolean;
  onCancel: () => void;
  onNext?: () => void;
  visualChoices?: boolean;
  onSaved: (revision: string) => void;
}) {
  const [album,setAlbum] = useState<ReturnType<typeof makeEditorialCoverReview>>();
  const [selection,setSelection] = useState('');
  const [visibility,setVisibility] = useState<Set<string>>();
  const [reload,setReload] = useState(0);
  const [pending,setPending] = useState(false);
  const [issued,setIssued] = useState(false);
  const [problem,setProblem] = useState('');
  const saving = useRef(false);
  const stable = useRef(false);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(()=>{
    if(visualChoices){title.current?.focus({preventScroll:true});title.current?.scrollIntoView?.({block:'start'});}
  },[gym.id,visualChoices]);
  useEffect(() => {
    stable.current = true;
    return () => {stable.current=false;};
  },[]);
  useEffect(() => {
    const ctrl = new AbortController();
    void Promise.resolve().then(() => adapter.load(gym.id,ctrl.signal)).then(result => {
      if (!ctrl.signal.aborted) setAlbum(makeEditorialCoverReview(gym,result));
    }).catch(() => {
      if (!ctrl.signal.aborted) setProblem('Foto approvate o versione non verificabili. Rileggi la galleria.');
    });
    return () => ctrl.abort();
  },[adapter,gym,reload]);

  const photos = visualChoices ? album?.photos : album?.choices;
  const hidden = visibility ?? new Set(album?.hidden);
  const picked = album?.photos.find(([id]) => id === selection);
  const cover = selection || (visualChoices ? album?.primary : '') || '';
  const coverHidden = !!cover && hidden.has(cover);
  const request = album?.request(cover, visualChoices ? visibility : undefined);
  async function save() {
    if (!request || saving.current || issued) return;
    saving.current=true;
    setPending(true);
    let revision: string | undefined;
    try {
      const result = await adapter.save(request);
      if (result.error?.code==='PT409') {
        setProblem('La galleria è cambiata. Rileggila e ricontrolla le scelte prima di salvare.');
        setIssued(true);
      } else if (result.error || !isEditorialCoverRevision(result.data) || result.data===request.p_expected_revision) {
        setProblem('Salvataggio non confermato. La scelta resta in anteprima. Rileggi prima di riprovare.');
        setIssued(true);
      } else revision = result.data;
    } catch {
      setProblem('Salvataggio non confermato. La scelta resta in anteprima. Rileggi prima di riprovare.');
      setIssued(true);
    } finally {
      saving.current=false;
      if (stable.current) setPending(false);
    }
    if (revision && stable.current) onSaved(revision);
  }
  const base = localMediaBase.replace(/\/?$/,'/');
  return <section className="cb-editorial-media__cover" aria-label="Modifica copertina dell’album">
    <h3 ref={title} tabIndex={visualChoices?-1:undefined}>Copertina: {gym.name}</h3>
    {!album && !problem && <p role="status">Verifica delle foto approvate…</p>}
    {problem && <p role="alert">{problem}{' '}
      <button type="button" disabled={pending} onClick={() => {
        setProblem(''); setIssued(false); setAlbum(undefined); setVisibility(undefined); setReload(x=>x+1);
      }}>Rileggi galleria</button>
    </p>}
    {album && <>
      {!photos?.length && <p>Nessuna foto approvata e visibile disponibile per la copertina.</p>}
      {!!photos?.length && <fieldset disabled={pending} className={visualChoices?'cb-editorial-media__cover-options':undefined}>
        <legend>{visualChoices?'Scegli la copertina e le foto da mostrare':'Scegli una foto approvata e visibile'}</legend>
        {photos.map(([id,media],index) => <div key={id}><label>
          <input type="radio" name="editorial-media-cover" value={id}
            checked={(selection || album.primary)===id} disabled={visualChoices&&hidden.has(id)} onChange={()=>setSelection(id)} />
          {visualChoices&&<img src={base+media.url.slice(1)} alt="" loading="lazy" decoding="async" />}
          <span>{media.caption || 'Foto ' + (index + 1)}{album.primary===id && ' (attuale)'}</span>
        </label>
          {visualChoices&&<label className="cb-editorial-media__visibility">
            <input type="checkbox" checked={!hidden.has(id)}
              aria-label={'Mostra in galleria: '+(media.caption || 'Foto '+(index+1))}
              onChange={event=>{
              const next=new Set(hidden);
              if(event.target.checked)next.delete(id);else next.add(id);
              setVisibility(next);
            }} />
            Mostra in galleria
          </label>}
        </div>)}
      </fieldset>}
      {coverHidden&&visualChoices&&<p role="status">Per nascondere la copertina attuale, scegli un’altra foto visibile.</p>}
      {selection && !picked && <p role="status">La foto scelta non è più disponibile; selezionane un’altra.</p>}
      {picked && <figure className="cb-editorial-media__cover-preview">
        <img src={base + picked[1].url.slice(1)} alt={picked[1].caption || 'Anteprima copertina di ' + gym.name}
          loading="lazy" decoding="async" />
        <figcaption>{coverHidden ? 'Questa foto non sarà visibile' : request ? 'Anteprima, non ancora salvata' : 'Nessuna modifica alla copertina'}</figcaption>
      </figure>}
    </>}
    {pending && <p role="status">Salvataggio delle foto…</p>}
    <div className={visualChoices?'cb-editorial-media__cover-actions':undefined}>
    <button className={visualChoices?'btn btn-accent':undefined} type="button" disabled={pending || issued || !request} onClick={() => void save()}>
      {visualChoices ? (hasNext ? 'Salva foto e continua' : 'Salva foto') : 'Salva copertina'}
    </button>{' '}
    {onNext&&<><button className={visualChoices?'btn btn-light':undefined} type="button" disabled={pending||issued} onClick={onNext}>Salta e continua</button>{' '}</>}
    <button className={visualChoices?'btn btn-light':undefined} type="button" disabled={pending} onClick={onCancel}>{visualChoices?'Esci dalla revisione':'Annulla modifica'}</button>
    </div>
  </section>;
}
