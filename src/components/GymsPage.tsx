import { useEffect, useMemo, useState } from 'react';
import { AtlasShell, IndexResultRow, IndexTemplate, OrganizationTemplate, V1Brand, V1Categories, V1FloatingNavigation } from '../cimabecco-v1';
import { AlpineAtlasMap, type NaturalMapPoint } from './AlpineAtlasMap';

type Discipline = 'climbing' | 'boulder' | 'lead' | 'top-rope' | 'speed';
const DISCIPLINES: Record<Discipline, string> = {
  climbing: 'Arrampicata', boulder: 'Boulder', lead: 'Lead', 'top-rope': 'Top rope', speed: 'Speed',
};
type Gym = {
  id: string; slug: string; name: string; city: string; region: string; address: string;
  website?: string; phone: string | null; email: string | null;
  disciplines: Discipline[]; description: string; sources: string[]; verifiedOn: string;
  openingHours?: {
    timezone: 'Europe/Rome'; checkedOn: string; source: string;
    week: Array<{ day: keyof typeof DAY_LABELS; season?: [number, number]; intervals: Array<{ opens: string; closes: string }> }>;
  };
  height: { metres: number; kind: 'wall' | 'tower' | 'boulder'; source: string } | null;
  position: { lat: number; lng: number; source: string; license: string } | null;
  media: Array<{ kind: 'photo' | 'logo'; url: string; source: string; author: string; license: string; licenseUrl: string; caption?: string; subjectVerified: boolean; reuseAllowed: boolean }>;
};

const DAY_LABELS = { mon:'Lunedì', tue:'Martedì', wed:'Mercoledì', thu:'Giovedì', fri:'Venerdì', sat:'Sabato', sun:'Domenica' };
const MONTH_LABELS = ['gennaio','febbraio','marzo','aprile','maggio','giugno','luglio','agosto','settembre','ottobre','novembre','dicembre'];

const BASE = import.meta.env.BASE_URL;
const INDEX = BASE + 'palestre/';
const href = (gym: Gym) => INDEX + gym.slug + '/';
const fold = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('it-IT').trim();
const readSlug = () => {
  const cleanPath = window.location.pathname.slice(BASE.length);
  return (window.location.hash.match(/^#palestre\/([a-z0-9-]+)$/) ??
    cleanPath.match(/^palestre\/([a-z0-9-]+)\/?$/))?.[1] ?? null;
};
function allowedMedia(gym: Gym, kind: 'photo' | 'logo') {
  return gym.media.find(x => x.kind === kind && x.subjectVerified && x.reuseAllowed && x.author && x.license &&
    x.source.startsWith('https://') && x.url.startsWith('https://') && x.licenseUrl?.startsWith('https://'));
}
function mediaImage(media: NonNullable<ReturnType<typeof allowedMedia>>, alt: string) {
  return <img src={media.url} alt={alt} loading="lazy" decoding="async" />;
}
function mediaCredit(media: NonNullable<ReturnType<typeof allowedMedia>>) {
  return <>{media.caption && media.caption + ' · '}<a href={media.source} rel="noopener noreferrer">{media.author}</a> · <a href={media.licenseUrl} rel="noopener noreferrer">{media.license}</a></>;
}
function gymMapPoint(gym: Gym): NaturalMapPoint[] {
  return gym.position ? [{ lat: gym.position.lat, lng: gym.position.lng, slug: gym.slug, name: gym.name, subtype: 'gym' }] : [];
}

function GymDossier({ gym }: { gym: Gym }) {
  const photo = allowedMedia(gym, 'photo');
  const logo = allowedMedia(gym, 'logo');
  const facts = [
    ['Indirizzo', gym.address], ['Regione', gym.region], ['Discipline', gym.disciplines.map(x => DISCIPLINES[x]).join(', ')],
    ...(gym.height ? [[gym.height.kind === 'tower' ? 'Altezza della torre' : gym.height.kind === 'boulder' ? 'Altezza pareti boulder dichiarata' : 'Altezza delle pareti dichiarata', gym.height.metres.toLocaleString('it-IT') + ' m']] : []),
  ];
  const map = gym.position && <div className="cbv1-explore__map">
    <AlpineAtlasMap places={[]} kind="borgo" naturalPoints={gymMapPoint(gym)} fitNaturalPoints
      presentation="detail" initialBasemap="topo" pitch={0} height="100%" />
  </div>;
  return <OrganizationTemplate
    kind="gym" title={gym.name} summary={gym.description}
    logo={logo && mediaImage(logo, 'Logo di ' + gym.name)}
    actions={<a href={gym.sources[0]} rel="noopener noreferrer">Sito ufficiale</a>}
    mediaStage={photo ? <figure className="cbv1-org__photo">{mediaImage(photo, gym.name)}<figcaption>{mediaCredit(photo)}</figcaption></figure> : map || undefined}
    indexHref={INDEX} indexLabel="Tutte le palestre" board={[]}
    sections={[
      { id: 'struttura', title: 'LA STRUTTURA.', content: <dl className="cbv1-org__facts">
        {facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl> },
      { id: 'orari', title: 'ORARI DI APERTURA.', content: gym.openingHours ? <>
        <dl className="cbv1-org__facts">{gym.openingHours.week.map(row => <div key={row.day}>
          <dt>{DAY_LABELS[row.day]}{row.season ? ' (' + MONTH_LABELS[row.season[0]-1] + '–' + MONTH_LABELS[row.season[1]-1] + ')' : ''}</dt>
          <dd>{row.intervals.length ? row.intervals.map(period => period.opens + '–' + period.closes).join(' · ') : 'Chiuso'}</dd>
        </div>)}</dl>
        <p>Orario locale, verificato il {gym.openingHours.checkedOn.split('-').reverse().join('/')}. Per festività, eccezioni, corsi e primo accesso verifica sul sito del gestore.</p>
        <a href={gym.openingHours.source} rel="noopener noreferrer">Fonte ufficiale degli orari</a>
      </> : <p>Orari non confermati. <a href={gym.sources[0]} rel="noopener noreferrer">Verifica sul sito del gestore</a>.</p> },
      { id: 'contatti', title: 'CONTATTI.', content: <ul>
        <li><a href={gym.sources[0]} rel="noopener noreferrer">Informazioni ufficiali</a></li>
        {gym.phone && <li><a href={'tel:' + gym.phone}>{gym.phone}</a></li>}
        {gym.email && <li><a href={'mailto:' + gym.email}>{gym.email}</a></li>}
        <li>{gym.position ? <a href={gym.position.source} rel="noopener noreferrer">Posizione su OpenStreetMap</a> :
          <a href={'https://www.openstreetmap.org/search?query=' + encodeURIComponent(gym.address)} rel="noopener noreferrer">Cerca l’indirizzo su OpenStreetMap</a>}</li>
      </ul> },
    ]}
    sourceLinks={<><p>Fonti della scheda · verificate il {gym.verifiedOn.split('-').reverse().join('/')}. Per orari e prezzi aggiornati consulta il gestore.</p>
      <ul>{gym.sources.map((link, index) => <li key={link}><a href={link} rel="noopener noreferrer">Fonte ufficiale {index + 1}</a></li>)}</ul>
      {logo && <p>Logo: {mediaCredit(logo)}</p>}
      {photo && <p>Foto: {mediaCredit(photo)}</p>}
      {gym.position && <p>Posizione: © <a href="https://www.openstreetmap.org/copyright">contributori OpenStreetMap</a> · {gym.position.license}</p>}</>}
  />;
}

export function GymsPage() {
  const [gyms, setGyms] = useState<Gym[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [slug, setSlug] = useState(readSlug);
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
    fold([gym.name, gym.city, gym.region, gym.address].join(' ')).includes(fold(query))
  ).sort((a,b) => a.name.localeCompare(b.name,'it')), [gyms, region, discipline, query]);
  const points = useMemo(() => filtered.flatMap(gymMapPoint), [filtered]);
  const selectedGym = filtered.find(x => x.slug === selected);
  const detail = gyms?.find(x => x.slug === slug);
  if (detail) return <GymDossier gym={detail} />;
  if (slug) return <main className="cbv1-index">
    <p role="status">{loadError ? 'Impossibile caricare il catalogo.' : gyms ? 'Palestra non trovata.' : 'Caricamento della scheda…'}</p>
    <a href={INDEX}>Tutte le palestre</a>
  </main>;

  const stage = points.length > 0 ? <div className="cbv1-explore__map">
    <AlpineAtlasMap places={[]} kind="borgo" naturalPoints={points} fitNaturalPoints presentation="index" height="100%"
      initialBasemap="topo" highlightedNaturalSlug={selectedGym?.slug} onNaturalSelect={p => setSelected(p.slug)} />
    {selectedGym && <aside className="cbv1-explore__preview" aria-label={'Palestra selezionata: ' + selectedGym.name}>
      <button type="button" className="cbv1-explore__preview-close" aria-label="Chiudi anteprima" onClick={() => setSelected(null)}>×</button>
      <strong>{selectedGym.name}</strong><a href={href(selectedGym)}>Apri scheda</a>
    </aside>}
  </div> : <div className="cbv1-org__stage-fallback"><strong>POSIZIONI DOCUMENTATE.</strong><p>Nessun punto verificato per i risultati attuali.</p></div>;
  return <AtlasShell layout="index" brand={<V1Brand />} categories={<V1Categories active="palestre" />}
    floatingNavigation={<V1FloatingNavigation />} railLabel="Indice delle palestre di arrampicata" stageLabel="Mappa delle palestre"
    stage={stage} railFooter={<p className="cbv1-rail__source">Repertorio in ampliamento · <a href="https://www.openstreetmap.org/copyright">© contributori OpenStreetMap</a></p>}>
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
      renderRow={gym => { const photo = allowedMedia(gym, 'photo'); return <IndexResultRow href={href(gym)} title={gym.name}
        eyebrow={gym.city + ' · ' + gym.region} summary={gym.description} facts={gym.disciplines.map(x => DISCIPLINES[x]).join(' · ')}
        media={photo && mediaImage(photo, gym.name)} mediaCaption={photo ? [photo.caption, photo.author,photo.license].filter(Boolean).join(' · ') : undefined}
        highlighted={selectedGym?.slug === gym.slug} />; }}
    />
  </AtlasShell>;
}
