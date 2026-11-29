import { useEffect, useMemo, useState } from 'react';
import { SiteFooter, SiteHeader } from './SiteChrome';
import { DetailLayout, DetailFacts, DetailMetrics, DetailSectionHeading } from './DetailPrimitives';
import { usePageTitle } from '../lib/pageTitle';
import '../alpineAtlas.css';
import '../alpineExplore.css';
import '../locationProfile.css';

type Quality = { gate: 'G0' | 'G1' | 'G2' | 'G3'; seoIndexable: boolean; publishable: boolean };
type CaiMedia = {
  kind: 'photo' | 'institutional_logo' | 'coat_of_arms';
  url: string; caption?: string; sourceUrl: string; author: string; licence: string;
  subjectVerified: boolean; reuseAllowed: boolean
};
type CaiBoardLink = { kind: 'news' | 'courses' | 'activities' | 'events'; name: string; url: string; checkedAt: string };
type CaiCourseListing = {
  id: string; title: string; sourceUrl: string; startsOn: string;
  datePrecision: 'day'; dateType: 'course_start_date_reported';
  registrationStatus: 'unverified'; checkedAt: string;
};
type CaiBoardItem = {
  id: string; title: string; sourceUrl: string; category: 'news' | 'course_announcement' | 'activity_announcement';
  publishedAt?: string | null; publishedOn?: string | null; startsAt?: string | null; endsAt?: string | null;
};
type CaiOrganization = {
  id: string; kind: 'organization'; subtype: 'cai_section' | 'cai_subsection';
  organizationId: string; slug: string; name: string; displayName: string;
  sourceIds: { cai: { tipo: string; codice: string } };
  quality: Quality;
  headOffice?: { addressLines: string[] } | null;
  physicalOffices?: Array<{ addressLines?: string[] }>;
  facts?: Record<string, { value?: string | number }>;
  description?: string | null; history?: string | null;
  contacts?: Array<{ type: string; value: string }>;
  websites?: Array<{ url: string }>;
  verifiedHomepage?: { url: string; checkedAt: string };
  boardLinks?: CaiBoardLink[]; boardItems?: CaiBoardItem[]; courseListings?: CaiCourseListing[];
  media?: CaiMedia[];
  relations?: Array<{ type: string; targetId?: string; fromId?: string; toId?: string }>;
};
type CaiRelease = {
  releaseChannel: string; isPublished: boolean; entities: CaiOrganization[];
  generatedAt: string;
};
const EMPTY: CaiRelease = { releaseChannel: '', isPublished: false, entities: [], generatedAt: '' };
const BASE = import.meta.env.BASE_URL;
const SECTION_BASE = BASE + 'sezioni-cai/';
const stamp = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null :
    date.toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });
};
function sectionSlug(): string | null {
  const parts = window.location.pathname.replace(/\/+/g, '/').replace(/^\/|\/$/g, '').split('/');
  const base = BASE.replace(/^\/|\/$/g, '');
  if (base && parts[0] === base) parts.shift();
  if (parts.length === 1 && parts[0] === 'sezioni-cai') return null;
  if (parts.length === 2 && parts[0] === 'sezioni-cai' && /^[a-z0-9-]{2,120}$/.test(parts[1])) return parts[1];
  const match = /^#sezioni-cai(?:\/([a-z0-9-]+))?$/.exec(window.location.hash);
  return match?.[1] ?? null;
}
function officialLink(url: string, label: string) {
  return <a href={url} target="_blank" rel="noopener noreferrer">{label} ↗</a>;
}
function boardType(item: CaiBoardItem) {
  return item.category === 'course_announcement' ? 'CORSI' :
    item.category === 'activity_announcement' ? 'ATTIVITÀ' : 'NOVITÀ';
}
function verifiedVisuals(media: CaiMedia[] | undefined) {
  return (media ?? []).filter(m => m.subjectVerified && m.reuseAllowed &&
    Boolean(m.licence && m.author && m.sourceUrl && m.url));
}
function Board({ organization }: { organization: CaiOrganization }) {
  const articles = (organization.boardItems ?? [])
    .filter(item => item.title && item.sourceUrl && (item.publishedAt || item.publishedOn))
    .sort((a, b) => (b.publishedAt || b.publishedOn || '').localeCompare(a.publishedAt || a.publishedOn || ''));
  const courses = (organization.courseListings ?? [])
    .filter(item => item.title && item.sourceUrl && /^\d{4}-\d{2}-\d{2}$/.test(item.startsOn))
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn));
  const sources = organization.boardLinks ?? [];
  if (!articles.length && !sources.length && !courses.length) return null;
  return <section className="cb-detail-group cb-location-section" id="cai-bacheca">
    <DetailSectionHeading kicker="AGGIORNAMENTI" title="BACHECA DELLA SEZIONE."
      description="Notizie, corsi e iniziative dai canali ufficiali. La data della pubblicazione non coincide necessariamente con il giorno dell'attività."/>
    {courses.length > 0 && <>
      <h3>Corsi con data di inizio dichiarata</h3>
      <div className="cb-atlas-grid">{courses.slice(0, 12).map(item => <a key={item.id}
        className="cb-atlas-card" href={item.sourceUrl} target="_blank" rel="noopener noreferrer">
        <span className="cb-atlas-kind">CORSO CAI</span>
        <h3>{item.title}</h3>
        <p className="cb-location-muted-note">Inizio indicato dalla sezione: {
          stamp(item.startsOn + 'T12:00:00Z') ?? item.startsOn
        }</p>
        <p className="cb-location-muted-note">Iscrizioni e programma da riconfermare</p>
        <span className="cb-atlas-card-go">LEGGI LA SCHEDA UFFICIALE ↗</span>
      </a>)}</div>
    </>}
    {articles.length > 0 && <div className="cb-atlas-grid">
      {articles.slice(0, 12).map(item => <a key={item.id} className="cb-atlas-card"
        href={item.sourceUrl} target="_blank" rel="noopener noreferrer">
        <span className="cb-atlas-kind">{boardType(item)}</span>
        <h3>{item.title}</h3>
        <p className="cb-location-muted-note">Pubblicato il {item.publishedAt ? stamp(item.publishedAt) : (item.publishedOn ? stamp(item.publishedOn + 'T12:00:00Z') : null)}</p>
        {item.startsAt && <p className="cb-location-muted-note">
          Inizio previsto: {stamp(item.startsAt) ?? 'da verificare'}</p>}
        <span className="cb-atlas-card-go">APRI LA FONTE ↗</span>
      </a>)}
    </div>}
    <div className="cb-location-actions">
      {sources.map(link => <a key={link.kind + link.url} className="cb-location-action-primary"
        href={link.url} target="_blank" rel="noopener noreferrer">
        {link.name} ↗
      </a>)}
    </div>
    <p className="cb-location-muted-note">Programmi, iscrizioni, modifiche e cancellazioni vanno confermati direttamente dalla sezione.</p>
  </section>;
}
function Profile({ organization }: { organization: CaiOrganization }) {
  const visuals = verifiedVisuals(organization.media);
  const emblem = visuals.find(m => m.kind === 'institutional_logo' || m.kind === 'coat_of_arms');
  const photographs = visuals.filter(m => m.kind === 'photo');
  const year = organization.facts?.foundationYearReported?.value;
  const region = organization.facts?.regionalNameReported?.value;
  const contacts = organization.contacts ?? [];
  const websites = organization.websites ?? [];
  const locations = organization.headOffice?.addressLines ?? [];
  const rows = [
    { label: 'Tipo di organizzazione', value: organization.subtype === 'cai_subsection' ? 'Sottosezione CAI' : 'Sezione CAI' },
    ...(locations.length ? [{ label: 'Sede legale dichiarata', value: locations.join(', ') }] : []),
    ...(region ? [{ label: 'Regione dichiarata', value: region }] : []),
    ...contacts.filter(c => ['email', 'pec', 'telefono'].includes(c.type))
      .map(c => ({ label: c.type === 'pec' ? 'PEC' : c.type === 'email' ? 'Email istituzionale' : 'Telefono', value: c.value }))
  ];
  return <DetailLayout backHref={SECTION_BASE} backLabel="Tutte le sezioni CAI"
    sidebarLabel={'Contatti e riferimenti '+organization.name}
    sidebar={<div className="cb-location-side-map">
      <div className="cb-detail-group" style={{ padding: '1.5rem' }}>
        <DetailSectionHeading kicker="SEDI E CONTATTI" title="RIFERIMENTI UFFICIALI."/>
        {locations.length > 0 && <p>{locations.join(', ')}</p>}
        {organization.verifiedHomepage && <p>{officialLink(organization.verifiedHomepage.url, 'Sito della sezione')}</p>}
        {websites.map(w => <p key={w.url}>{officialLink(w.url, 'Sito dichiarato dal CAI')}</p>)}
        <p className="cb-location-muted-note">Questa è la sede istituzionale indicata dalla fonte, non una geolocalizzazione verificata. Non sono indicate strutture o sentieri gestiti senza prova specifica.</p>
      </div>
    </div>}>
    <header className="cb-location-hero">
      <div className="cb-location-hero-copy">
        <span className="cb-atlas-kind">
          {organization.subtype === 'cai_subsection' ? 'SOTTOSEZIONE CAI' : 'SEZIONE CAI'}
        </span>
        <h1>{organization.displayName}</h1>
        <p className="cb-location-lead">{organization.description ||
          'Anagrafica istituzionale verificata. Ulteriori approfondimenti sono in revisione.'}</p>
        <DetailMetrics label="Dati della sezione" items={[
          ...(year ? [{ label: 'Anno di fondazione', value: String(year) }] : []),
          ...(region ? [{ label: 'Regione', value: String(region) }] : []),
          { label: 'Identità', value: organization.quality.gate }
        ]}/>
      </div>
      {emblem && <figure className="cb-location-hero-media">
        <img src={emblem.url} alt={'Logo/stemma documentato della '+organization.displayName}
          loading="eager" decoding="async"/>
        <figcaption>{emblem.caption || organization.displayName}</figcaption>
      </figure>}
    </header>
    <section className="cb-detail-group cb-detail-group--first cb-location-section" id="cai-anagrafica">
      <DetailSectionHeading kicker="DATI ISTITUZIONALI" title="LA SEZIONE."
        description="Informazioni verificate con codice dell'organizzazione e fonti ufficiali."/>
      <DetailFacts rows={rows}/>
    </section>
    {organization.description && <section className="cb-detail-group cb-location-section" id="cai-storia">
      <DetailSectionHeading kicker="IDENTITÀ E STORIA" title="UNA STORIA SUL TERRITORIO."/>
      <p>{organization.description}</p>
      {organization.history && <p>{organization.history}</p>}
    </section>}
    <Board organization={organization}/>
    {photographs.length > 0 && <section className="cb-detail-group cb-location-section">
      <DetailSectionHeading kicker="ARCHIVIO VISIVO" title="FOTOGRAFIE DOCUMENTATE."/>
      <div className="cb-atlas-grid">{photographs.map(p => <figure key={p.url}>
        <img src={p.url} alt={p.caption || organization.displayName} loading="lazy" decoding="async"/>
        <figcaption>{p.caption || organization.displayName}</figcaption>
      </figure>)}</div>
    </section>}
    {!!organization.relations?.length && <section className="cb-detail-group cb-location-section">
      <DetailSectionHeading kicker="COLLEGAMENTI" title="STRUTTURE E RUOLI VERIFICATI."/>
      <p>Le relazioni fra sezioni e strutture sono esposte solo quando esiste una dichiarazione specifica del relativo ruolo.</p>
      <ul>{organization.relations.map((r, i) => <li key={i}>
        {r.type === 'owned_by' ? 'Proprietà' : r.type === 'managed_by' ? 'Gestione' : r.type}
        {' · '}{r.fromId || r.targetId || 'Identità verificata'}
      </li>)}</ul>
    </section>}
    <p className="cb-location-muted-note">Questa pagina non certifica la percorribilità dei sentieri o l’apertura dei rifugi. I dati istituzionali possono cambiare: verifica prima di recarti in sede.</p>
  </DetailLayout>;
}
export function CaiOrganizationsPage() {
  const [release, setRelease] = useState<CaiRelease>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [query, setQuery] = useState('');
  const slug = sectionSlug();
  useEffect(() => {
    let active = true;
    fetch(BASE + 'data/atlas/cai-organizations-v1.json', { cache: 'no-cache' })
      .then(r => { if (!r.ok) throw new Error('Catalogo non disponibile'); return r.json() as Promise<CaiRelease>; })
      .then(v => {
        if (active && v?.isPublished && v.releaseChannel === 'CAI_ORGANIZATIONS_G1_G2' && Array.isArray(v.entities)) {
          setRelease(v);
        }
      }).catch(() => {}).finally(() => { if (active) setLoaded(true); });
    return () => { active = false; };
  }, []);
  const entities = useMemo(() => release.entities.filter(e =>
    e.kind === 'organization' && e.quality?.publishable &&
    (e.quality.gate === 'G1' || e.quality.gate === 'G2') &&
    typeof e.slug === 'string' && /^[a-z0-9-]+$/.test(e.slug)), [release]);
  const current = slug ? entities.find(e => e.slug === slug) : null;
  const filtered = entities.filter(e => e.displayName.toLocaleLowerCase('it')
    .includes(query.toLocaleLowerCase('it'))).sort((a, b) => a.displayName.localeCompare(b.displayName, 'it'));
  usePageTitle((current?.displayName || 'Sezioni del Club Alpino Italiano') + ' · Cima Becco');
  return <div className="cb-atlas-page">
    <SiteHeader sticky/>
    <main className={slug ? 'cb-atlas-shell cb-atlas-shell--detail' : 'cb-atlas-shell'}>
      {current ? <Profile organization={current}/> : slug ?
        <section className="cb-atlas-empty">
          <h1>Scheda non disponibile</h1>
          <p>La sezione non ha ancora superato i controlli d'identità e qualità, oppure l'URL non è valido.</p>
          <a href={SECTION_BASE}>Esplora le sezioni CAI</a>
        </section> : <>
          <div className="cb-atlas-overline">CIMA BECCO / TERRITORIO / CAI</div>
          <div className="cb-atlas-intro">
            <div><span className="cb-atlas-eyebrow">SEZIONI E SOTTOSEZIONI</span>
              <h1>CHI FA VIVERE LA MONTAGNA.</h1>
              <p>Organizzazioni territoriali del Club Alpino Italiano, attività e contatti.
                Nessuna sottosezione viene associata automaticamente per vicinanza geografica.</p>
            </div>
          </div>
          <div className="cb-atlas-toolbar">
            <label htmlFor="cai-search">CERCA UNA SEZIONE</label>
            <input id="cai-search" type="search" value={query}
              onChange={e => setQuery(e.target.value)} placeholder="Nome della sezione o sottosezione…"/>
            <span>{filtered.length} organizzazioni verificate</span>
          </div>
          <div className="cb-atlas-grid">{filtered.map((o, i) =>
            <a key={o.id} className="cb-atlas-card" href={SECTION_BASE + o.slug + '/'}>
              <span className="cb-atlas-card-count">{String(i + 1).padStart(2, '0')}</span>
              <span className="cb-atlas-kind">{o.subtype === 'cai_subsection' ? 'SOTTOSEZIONE' : 'SEZIONE'}</span>
              {verifiedVisuals(o.media).find(m => m.kind === 'institutional_logo')?.url &&
                <img className="cb-atlas-card-photo"
                  src={verifiedVisuals(o.media).find(m => m.kind === 'institutional_logo')?.url}
                  alt="" loading="lazy"/>}
              <h2>{o.displayName}</h2>
              {o.facts?.regionalNameReported?.value &&
                <strong>{o.facts.regionalNameReported.value}</strong>}
              <span className="cb-atlas-card-go">SCOPRI LA SEZIONE ↗</span>
            </a>)}</div>
          {!filtered.length && <section className="cb-atlas-empty">
            <h2>{loaded ? 'Nessuna sezione verificata disponibile.' : 'Caricamento catalogo…'}</h2>
            <p>Mostriamo solamente i dati che hanno superato i controlli sulle identità e sulle fonti.</p>
          </section>}
        </>}
    </main>
    <SiteFooter/>
  </div>;
}
