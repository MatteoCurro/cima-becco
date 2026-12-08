import { OrganizationPublishedBoardSlot } from './OrganizationPublishedBoardSlot';
import { ContextualEditorialAdminLink } from './ContextualEditorialAdminLink';
import { lazy, Suspense } from 'react';
import { usePublishedDescription } from '../lib/descriptionPublication';
import {PublishedRichDescription} from './PublishedRichDescription';
import { useEffect, useMemo, useState } from 'react';
import { AtlasShell, IndexResultRow, IndexTemplate, OrganizationTemplate, V1Brand, V1Categories, V1FloatingNavigation } from '../cimabecco-v1';
import { CloseIcon, ExternalLinkIcon, MapIcon } from './icons';
import { useGymGalleryPresentation } from '../lib/gymGalleryPresentation';
import { readGymIndexThumbs, selectGymIndexThumb } from '../lib/gymIndexThumbs';
import { gymPhotoId, selectGymMedia, selectPresentedGymPhotos, type GymMedia, type GymPhotoPresentation } from '../lib/gymMedia.mjs';
import './GymsPage.scss';
import { AlpineAtlasMap, type NaturalMapPoint } from './AlpineAtlasMap';

const PANEL_ENABLED=import.meta.env.VITE_EDITORIAL_ADMIN_ENABLED==='true';
const OrganizationClaimRequest=PANEL_ENABLED
  ? lazy(()=>import('./OrganizationClaimRequest').then(m=>({default:m.OrganizationClaimRequest})))
  : null;

type Discipline = 'climbing' | 'boulder' | 'lead' | 'top-rope' | 'speed';
const DISCIPLINES: Record<Discipline, string> = {
  climbing: 'Arrampicata', boulder: 'Boulder', lead: 'Lead', 'top-rope': 'Top rope', speed: 'Speed',
};
type GymPosition = { lat: number; lng: number; source: string } & (
  | { provider?: 'osm'; license: 'ODbL' }
  | { provider: 'anncsu'; precision: 'address'; license: 'CC BY 4.0'; release: string; accessId: string; surveyMethod: number }
);
const ANNCSU_DATA = 'https://www.anncsu.gov.it/it/consultazione-dellarchivio/open-data/';
const ANNCSU_LICENSE = 'https://creativecommons.org/licenses/by/4.0/';
function AnncsuCredit() {
  return <><a href={ANNCSU_DATA}>ANNCSU (Agenzia delle Entrate / Istat)</a> · <a href={ANNCSU_LICENSE}>CC BY 4.0</a></>;
}
type AdmissionPriceType = 'single' | 'reduced' | 'student' | 'child' | 'family' | 'multi-entry' | 'subscription' | 'first-visit';
type AdmissionPrices = {
  currency: 'EUR'; checkedOn: string; source: string;
  options: Array<{type: AdmissionPriceType; label: string; amountCents: number; notes?: string}>;
};
const eur = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' });
function pricesDate(iso: string) {
  return iso.split('-').reverse().join('/');
}
type Gym = {
  id: string; slug: string; name: string; city: string; region: string; address: string;
  website?: string; aliases?: string[]; phone: string | null; email: string | null;
  disciplines: Discipline[]; description: string; sources: string[]; verifiedOn: string;
  admissionPrices?: AdmissionPrices;
  openingHours?: {
    timezone: 'Europe/Rome'; checkedOn: string; source: string;
    week: Array<{ day: keyof typeof DAY_LABELS; season?: [number, number]; intervals: Array<{ opens: string; closes: string }> }>;
  };
  height: { metres: number; kind: 'wall' | 'tower' | 'boulder'; source: string } | null;
  position: GymPosition | null;
  media: GymMedia[];
};

const DAY_LABELS = { mon:'Lunedì', tue:'Martedì', wed:'Mercoledì', thu:'Giovedì', fri:'Venerdì', sat:'Sabato', sun:'Domenica' };
const MONTH_LABELS = ['gennaio','febbraio','marzo','aprile','maggio','giugno','luglio','agosto','settembre','ottobre','novembre','dicembre'];

const BASE = import.meta.env.BASE_URL;
const INDEX = BASE + 'palestre/';
const INDEX_THUMBS = import.meta.env.VITE_GYM_INDEX_THUMBS === 'true';
const href = (gym: Gym) => INDEX + gym.slug + '/';
const fold = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('it-IT').trim();
const readSlug = () => {
  const cleanPath = window.location.pathname.slice(BASE.length);
  return (window.location.hash.match(/^#palestre\/([a-z0-9-]+)$/) ??
    cleanPath.match(/^palestre\/([a-z0-9-]+)\/?$/))?.[1] ?? null;
};
function mediaUrl(media: GymMedia) {
  return media.url.startsWith('/') ? BASE + media.url.slice(1) : media.url;
}
function GymIndexPhoto({ media, alt, derivative }: { media:GymMedia; alt:string; derivative:string|null }) {
  const [failed,setFailed]=useState(false);
  return <img src={derivative&&!failed ? BASE+derivative.slice(1) : mediaUrl(media)} alt={alt} loading="lazy" decoding="async"
    onError={derivative&&!failed?()=>setFailed(true):undefined} />;
}
function mediaCredit(media: GymMedia) {
  return <>{media.caption && media.caption + ' · '}<a href={media.source} rel="noopener noreferrer">{media.author}</a> · <a href={media.licenseUrl} rel="noopener noreferrer">{media.license}</a>{media.changes && <small className="cbv1-gym-photo-change"> · {media.changes}</small>}</>;
}
function GymGalleryPhoto({ media, gymName, number }: { media: GymMedia; gymName: string; number: number }) {
  const [failed, setFailed] = useState(false);
  return <figure className="cbv1-gym-gallery__item">
    {failed ? <p className="cbv1-gym-gallery__unavailable">Foto non disponibile. <a href={media.source} rel="noopener noreferrer">Apri l’originale</a></p> :
      <a href={mediaUrl(media)} className="cbv1-gym-gallery__photo"><img src={mediaUrl(media)} alt={media.caption || ('Foto ' + number + ' di ' + gymName)}
        loading="lazy" decoding="async" onError={() => setFailed(true)} /></a>}
    <figcaption>{mediaCredit(media)}</figcaption>
  </figure>;
}
function gymMapPoint(gym: Gym): NaturalMapPoint[] {
  return gym.position ? [{ lat: gym.position.lat, lng: gym.position.lng, slug: gym.slug, name: gym.name, subtype: 'gym' }] : [];
}

function GymDossier({ gym, presentation, galleryLoading, galleryUnavailable }: {
  gym: Gym; presentation?: GymPhotoPresentation; galleryLoading: boolean; galleryUnavailable: boolean;
}) {
  const publishedDescription = usePublishedDescription('gym', gym.id);
  const [photo, ...gallery] = galleryLoading || galleryUnavailable ? [] : selectPresentedGymPhotos(gym.media, gym.slug, presentation);
  const [logo] = selectGymMedia(gym.media, gym.slug, 'logo');
  const [failedPhotoUrl, setFailedPhotoUrl] = useState<string>();
  const [logoFailed, setLogoFailed] = useState(false);
  const [stageView, setStageView] = useState<'photo' | 'map'>(PANEL_ENABLED || photo ? 'photo' : 'map');
  const official = [gym.website, gym.sources[0]].find(url => url?.startsWith('https://'));
  const position = gym.position;
  const prices = gym.admissionPrices;
  const heightLabel = gym.height?.kind === 'tower' ? 'Altezza della torre' : gym.height?.kind === 'boulder' ? 'Altezza pareti boulder' : 'Altezza delle pareti';
  const facts = [
    ['Indirizzo', gym.address], ['Discipline', gym.disciplines.map(x => DISCIPLINES[x]).join(', ')],
    ...(position?.provider === 'anncsu' ? [['Punto sulla mappa', 'Civico, non ingresso della palestra']] : []),
    ...(gym.height ? [[heightLabel, gym.height.metres.toLocaleString('it-IT') + ' m']] : []),
  ];
  const map = position && <div className="cbv1-explore__map" aria-label="Mappa della palestra" role="region">
    <AlpineAtlasMap places={[]} kind="borgo" naturalPoints={gymMapPoint(gym)} fitNaturalPoints
      presentation="detail" initialBasemap="topo" pitch={0} height="100%" />
  </div>;
  const stage = galleryLoading && gym.media.some(item => item.kind === 'photo')
    ? <div className="cbv1-org__stage-fallback cbv1-gym-stage--empty"><p role="status">Caricamento delle foto…</p></div>
    : (photo || position) && <div className="cbv1-gym-stage">
    {photo && stageView === 'photo' ? <figure className="cbv1-org__photo" aria-label={'Foto di ' + gym.name}>
      {failedPhotoUrl === photo.url ? <div className="cbv1-gym-stage__media-error">
        <p>La foto non si è caricata.</p>
        <a href={photo.source} rel="noopener noreferrer">Apri la foto d’archivio <ExternalLinkIcon size={16}/></a>
      </div> : <img src={mediaUrl(photo)} alt={gym.name} decoding="async" onError={() => setFailedPhotoUrl(photo.url)} />}
      <figcaption>{mediaCredit(photo)}</figcaption>
    </figure> : map}
    {photo && position && <div className="cbv1-gym-stage__controls" role="group" aria-label="Vista della palestra">
      <button type="button" aria-pressed={stageView === 'photo'} onClick={() => setStageView('photo')}>Foto</button>
      <button type="button" aria-pressed={stageView === 'map'} onClick={() => setStageView('map')}><MapIcon size={16}/> Mappa</button>
    </div>}
  </div>;
  return <OrganizationTemplate
    kind="gym" title={gym.name} summary={<><span className="cbv1-gym__location">{gym.city}, {gym.region}</span><PublishedRichDescription kind="gym" atlasId={gym.id} description={publishedDescription ?? gym.description}/>{PANEL_ENABLED && <ContextualEditorialAdminLink kind="gym" atlasId={gym.id} />}{OrganizationClaimRequest && <Suspense fallback={null}><OrganizationClaimRequest kind="gym" atlasId={gym.id}/></Suspense>}</>}
    logo={logo && !logoFailed && <img className="cbv1-org__logo" src={mediaUrl(logo)} alt={'Logo di ' + gym.name} decoding="async" onError={() => setLogoFailed(true)} />}
    actions={official && <div className="cbv1-gym__actions"><a href={official} rel="noopener noreferrer">Sito ufficiale <ExternalLinkIcon size={16}/></a></div>}
    mediaStage={stage || <div className="cbv1-org__stage-fallback cbv1-gym-stage--empty">
      <span className="cbv1-org__stage-label">PALESTRE / {gym.region}</span>
      <p>La posizione sulla mappa non è ancora verificata.</p>
    </div>}
    indexHref={INDEX} indexLabel="Tutte le palestre" board={[]} hideEmptyBoard
    publishedBoard={<OrganizationPublishedBoardSlot kind="gym" atlasId={gym.id} renderHero={id => {
      const present = photo ? [photo, ...gallery] : gallery;
      const index = present.findIndex(item => gymPhotoId(item, gym.slug) === id);
      return index < 0 ? null : <GymGalleryPhoto key={id} media={present[index]} gymName={gym.name} number={index + 1}/>;
    }}/>}
    sections={[
      { id: 'struttura', title: 'LA STRUTTURA.', content: <dl className="cbv1-org__facts">
        {facts.map(([label, value]) => <div className="cbv1-org__fact" key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl> },
      { id: 'orari', title: 'ORARI DI APERTURA.', content: gym.openingHours ? <>
        <dl className="cbv1-org__facts">{gym.openingHours.week.map(row => <div className="cbv1-org__fact" key={row.day + (row.season?.join('-') ?? '')}>
          <dt>{DAY_LABELS[row.day]}{row.season ? ' (' + MONTH_LABELS[row.season[0]-1] + '–' + MONTH_LABELS[row.season[1]-1] + ')' : ''}</dt>
          <dd>{row.intervals.length ? row.intervals.map(period => period.opens + '–' + period.closes).join(' · ') : 'Chiuso'}</dd>
        </div>)}</dl>
        <p>Orario locale. Per festività, corsi e primo accesso, consulta il gestore.</p>
      </> : <p>Orari non disponibili. Consulta il gestore prima della visita.</p> },
      ...(prices?.options.length ? [{ id: 'prezzi', title: 'INGRESSI E PREZZI.', content: <>
        <dl className="cbv1-org__facts cbv1-gym__prices">{prices.options.map((option, i) => <div className="cbv1-org__fact" key={option.type + ':' + i}>
          <dt>{option.label}{option.notes && <small>{option.notes}</small>}</dt>
          <dd>{eur.format(option.amountCents / 100)}</dd>
        </div>)}</dl>
        <p>Verificati il <time dateTime={prices.checkedOn}>{pricesDate(prices.checkedOn)}</time> · <a href={prices.source} rel="noopener noreferrer">Tariffe ufficiali</a></p>
      </> }] : []),
      ...(gallery.length ? [{ id: 'foto', title: 'GALLERIA FOTOGRAFICA.', content: <div className="cbv1-gym-gallery">
        {gallery.map((item, index) => <GymGalleryPhoto key={item.url} media={item} gymName={gym.name} number={index + 2} />)}
      </div> }] : []),
      ...(gym.phone || gym.email ? [{ id: 'contatti', title: 'CONTATTI.', content: <div className="cbv1-org__links cbv1-gym__contacts">
        {gym.phone && <a href={'tel:' + gym.phone}>{gym.phone}</a>}
        {gym.email && <a href={'mailto:' + gym.email}>{gym.email}</a>}
      </div> }] : []),
    ]}
    sourceLinks={(logo || position) && <>
      {logo && <p>Logo: {mediaCredit(logo)}</p>}
      {position?.provider === 'anncsu'
        ? <p>Posizione del civico: <AnncsuCredit /></p>
        : position && <p>Posizione: © <a href="https://www.openstreetmap.org/copyright">contributori OpenStreetMap</a> · {position.license}</p>}
    </>}
  />;
}

export function GymsPage() {
  const [gyms, setGyms] = useState<Gym[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [slug, setSlug] = useState(readSlug);
  const [indexThumbs,setIndexThumbs]=useState<ReadonlyMap<string,string>|undefined>();
  useEffect(()=>{
    if(!INDEX_THUMBS||slug)return;
    const request=new AbortController();
    const timer=window.setTimeout(()=>{request.abort();setIndexThumbs(new Map());},2500);
    void fetch(BASE+'data/atlas/gym-index-thumbs-v1.json',{signal:request.signal})
      .then(resp=>resp.ok?resp.json():null).then(data=>{
        if(!request.signal.aborted)setIndexThumbs(readGymIndexThumbs(data));
      }).catch(()=>{if(!request.signal.aborted)setIndexThumbs(new Map());})
      .finally(()=>window.clearTimeout(timer));
    return ()=>{window.clearTimeout(timer);request.abort();};
  },[slug]);
  const [query, setQuery] = useState('');
  const [region, setRegion] = useState('');
  const [discipline, setDiscipline] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const updateSlug = () => setSlug(readSlug());
    window.addEventListener('hashchange', updateSlug);
    fetch(BASE + 'data/atlas/climbing-gyms-v1.json', { signal: controller.signal })
      .then(response => { if (!response.ok) throw new Error('Catalogo palestre non disponibile'); return response.json(); })
      .then((data: { gyms?: Gym[] }) => {
        if (!Array.isArray(data.gyms)) throw new Error('Catalogo palestre non valido');
        setGyms(data.gyms);
      })
      .catch(() => { if (!controller.signal.aborted) setLoadError(true); });
    return () => { controller.abort(); window.removeEventListener('hashchange', updateSlug); };
  }, []);
  const regions = useMemo(() => [...new Set((gyms ?? []).map(x => x.region))].sort((a,b) => a.localeCompare(b,'it')), [gyms]);
  const filtered = useMemo(() => (gyms ?? []).filter(gym =>
    (!region || gym.region === region) &&
    (!discipline || gym.disciplines.some(x => x === discipline)) &&
    fold([gym.name, ...(gym.aliases ?? []), gym.city, gym.region, gym.address].join(' ')).includes(fold(query))
  ).sort((a,b) => a.name.localeCompare(b.name,'it')), [gyms, region, discipline, query]);
  const points = useMemo(() => filtered.flatMap(gymMapPoint), [filtered]);
  const selectedGym = filtered.find(x => x.slug === selected);
  const usesAnncsu = filtered.some(gym => gym.position?.provider === 'anncsu');
  const detail = gyms?.find(x => x.slug === slug);
  const galleryPresentation = useGymGalleryPresentation(PANEL_ENABLED ? (slug ? detail?.id : '*') : undefined);
  if (detail) return <GymDossier key={detail.id} gym={detail}
    presentation={galleryPresentation.rows.get(detail.id)} galleryLoading={galleryPresentation.loading} galleryUnavailable={galleryPresentation.unavailable} />;
  if (slug) return <main className="cbv1-index">
    <p role="status">{loadError ? 'Impossibile caricare il catalogo.' : gyms ? 'Palestra non trovata.' : 'Caricamento della scheda…'}</p>
    <a href={INDEX}>Tutte le palestre</a>
  </main>;

  const stage = points.length > 0 ? <div className="cbv1-explore__map">
    <AlpineAtlasMap places={[]} kind="borgo" naturalPoints={points} fitNaturalPoints presentation="index" height="100%"
      initialBasemap="topo" highlightedNaturalSlug={selectedGym?.slug} onNaturalSelect={p => setSelected(p.slug)} />
    {selectedGym && <aside className="cbv1-explore__preview" aria-label={'Palestra selezionata: ' + selectedGym.name}>
      <button type="button" className="cbv1-explore__preview-close" aria-label="Chiudi anteprima" onClick={() => setSelected(null)}><CloseIcon size={18}/></button>
      <strong>{selectedGym.name}</strong>{selectedGym.position?.provider === 'anncsu' && <span>Posizione del civico</span>}<a href={href(selectedGym)}>Apri scheda</a>
    </aside>}
  </div> : <div className="cbv1-org__stage-fallback"><strong>POSIZIONI DOCUMENTATE.</strong><p>Nessun punto verificato per i risultati attuali.</p></div>;
  return <AtlasShell layout="index" brand={<V1Brand />} categories={<V1Categories active="palestre" />}
    floatingNavigation={<V1FloatingNavigation />} railLabel="Indice delle palestre di arrampicata" stageLabel="Mappa delle palestre"
    stage={stage} railFooter={<p className="cbv1-rail__source">Repertorio in ampliamento · <a href="https://www.openstreetmap.org/copyright">© contributori OpenStreetMap</a>{usesAnncsu && <> · Posizioni dei civici: <AnncsuCredit /></>}</p>}>
    {galleryPresentation.unavailable&&!galleryPresentation.loading&&<p role="status">Le foto delle palestre non sono disponibili in questo momento.{' '}
      <button type="button" className="btn btn-light" onClick={galleryPresentation.retry}>Riprova a caricare le foto</button>
    </p>}
    <IndexTemplate
      title="PALESTRE." description="Arrampicata e boulder in Italia. Il repertorio è in ampliamento."
      headingSlot={<span className="cbv1-index__eyebrow">ATLANTE / ARRAMPICATA</span>}
      filters={<div className="cbv1-cai__filters">
        <label>Cerca palestra o città<input type="search" value={query} onChange={event => setQuery(event.target.value)} /></label>
        <label>Regione<select value={region} onChange={event => setRegion(event.target.value)}>
          <option value="">Tutte le regioni</option>{regions.map(x => <option key={x}>{x}</option>)}
        </select></label>
        <label>Disciplina<select value={discipline} onChange={event => setDiscipline(event.target.value)}>
          <option value="">Tutte le discipline</option>{Object.entries(DISCIPLINES).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </select></label>
      </div>}
      items={filtered} getKey={gym => gym.id} resultLabel={() => gyms ? filtered.length + ' palestre' : 'Catalogo palestre'}
      emptyMessage={loadError ? 'Impossibile caricare il catalogo. Riprova più tardi.' : gyms ? 'Nessuna palestra corrisponde ai filtri.' : 'Caricamento del catalogo…'}
      renderRow={gym => {
        const [photo] = (galleryPresentation.loading || galleryPresentation.unavailable) ? [] : selectPresentedGymPhotos(gym.media, gym.slug, galleryPresentation.rows.get(gym.id));
        const photoPending=INDEX_THUMBS&&indexThumbs===undefined&&Boolean(photo);
        const metrics: {label:string;value:string}[]=[];
        if(gym.disciplines.length) metrics.push({ label:'Attività',value:gym.disciplines.map(x=>DISCIPLINES[x]).join(' · ') });
        if(gym.height) metrics.push({
          label:gym.height.kind==='boulder'?'Altezza boulder':'Altezza parete',
          value:gym.height.metres.toLocaleString('it-IT',{maximumFractionDigits:1})+' m',
        });
        return <IndexResultRow href={href(gym)} title={gym.name}
        eyebrow={gym.city + ' · ' + gym.region} summary={gym.description} metrics={metrics}
        missingMediaLabel={gym.media.some(item=>item.kind==='photo')
          ? galleryPresentation.loading||photoPending ? 'Caricamento foto…' : galleryPresentation.unavailable ? 'Galleria non disponibile' : undefined
          : 'Nessuna foto pubblicata'}
        media={photo&&!photoPending&&<GymIndexPhoto key={photo.url} media={photo} alt={gym.name}
          derivative={selectGymIndexThumb(indexThumbs, photo.url, gym.slug)} />} mediaCaption={photo&&!photoPending ? [photo.caption, photo.author,photo.license].filter(Boolean).join(' · ') : undefined}
        highlighted={selectedGym?.slug === gym.slug} />; }}
    />
  </AtlasShell>;
}
