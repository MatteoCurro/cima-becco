import { OrganizationPublishedBoardSlot } from './OrganizationPublishedBoardSlot';
import { caiHasCompleteBasicProfile } from '../data/caiBasicProfile';
import { ContextualEditorialAdminLink } from './ContextualEditorialAdminLink';
import { lazy, Suspense } from 'react';
import { usePublishedDescription } from '../lib/descriptionPublication';
import {PublishedRichDescription} from './PublishedRichDescription';
import { AtlasIcon } from './AtlasIcon';
import { useEffect, useMemo, useState } from 'react';
import { SiteFooter, SiteHeader } from './SiteChrome';
import { DetailLayout, DetailFacts, DetailMetrics, DetailSectionHeading } from './DetailPrimitives';
import { usePageTitle } from '../lib/pageTitle';
import { CaiIndexV1 } from './CaiIndexV1';
import { OrganizationTemplate, caiBoardToFeed } from '../cimabecco-v1';

const PANEL_ENABLED=import.meta.env.VITE_EDITORIAL_ADMIN_ENABLED==='true';
const OrganizationClaimRequest=PANEL_ENABLED
  ? lazy(()=>import('./OrganizationClaimRequest').then(m=>({default:m.OrganizationClaimRequest})))
  : null;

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
  source?: {provider: string; url: string};
  boardLinks?: CaiBoardLink[]; boardItems?: CaiBoardItem[]; courseListings?: CaiCourseListing[];
  media?: CaiMedia[];
  relations?: Array<{ type: string; targetId?: string; fromId?: string; toId?: string }>;
};
type CaiRelease = {
  releaseChannel: string; isPublished: boolean; entities: CaiOrganization[];
  generatedAt: string;
};
type CaiG0Source = {
  organizationId: string; subtype: 'cai_section'; name: string; displayName: string;
  regionReported?: string | null; sourceCode: string; directoryUrl: string;
  qualityGate: 'G0'; independentSiteVerified: false; individualDossierAllowed: false;
};
type CaiG0Census = {
  releaseChannel: 'CAI_NATIONAL_533_SOURCE_BROWSE_G0';
  sourceOnlyCatalogue: true; individualG0PagesAllowed: false; seoIndexable: false;
  currentG0Verified: 533; rows: CaiG0Source[];
};
type CaiListRow = {
  organizationId: string; displayName: string; region: string | null;
  subtype: 'cai_section' | 'cai_subsection'; verified: CaiOrganization | null;
  directoryUrl: string;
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
  return <a href={url} target="_blank" rel="noopener noreferrer">{label} <AtlasIcon name="arrow-up-right" size={14}/></a>;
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
        <span className="cb-atlas-card-go">LEGGI LA SCHEDA UFFICIALE <AtlasIcon name="arrow-up-right" size={14}/></span>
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
        <span className="cb-atlas-card-go">APRI LA FONTE <AtlasIcon name="arrow-up-right" size={14}/></span>
      </a>)}
    </div>}
    <div className="cb-location-actions">
      {sources.map(link => <a key={link.kind + link.url} className="cb-location-action-primary"
        href={link.url} target="_blank" rel="noopener noreferrer">
        {link.name} <AtlasIcon name="arrow-up-right" size={14}/>
      </a>)}
    </div>
    <p className="cb-location-muted-note">Programmi, iscrizioni, modifiche e cancellazioni vanno confermati direttamente dalla sezione.</p>
  </section>;
}
/** V1: lo stesso dossier viene usato anche per le palestre, senza nuovi fetch.
 * Un indirizzo istituzionale NON diventa una coordinata sullo stage.
 */
function ProfileV1({ organization }: { organization: CaiOrganization }) {
  const publishedDescription = usePublishedDescription('cai', organization.organizationId);
  const visuals = verifiedVisuals(organization.media);
  const logo = visuals.find(media => media.kind === 'institutional_logo' || media.kind === 'coat_of_arms');
  const cover = visuals.find(media => media.kind === 'photo');
  const region = organization.facts?.regionalNameReported?.value;
  const foundation = organization.facts?.foundationYearReported?.value;
  const contacts = (organization.contacts ?? []).filter(contact =>
    ['email','pec','telefono'].includes(contact.type));
  const office = organization.headOffice?.addressLines?.join(', ');
  const sections = [
    ...(organization.description || organization.history ? [{
      id: 'cai-identita', eyebrow: 'IDENTITÀ', title: 'LA SEZIONE.',
      content: <div className="cbv1-org__text">
        {organization.description && <p>{organization.description}</p>}
        {organization.history && <p>{organization.history}</p>}
      </div>,
    }] : []),
    {
      id: 'cai-riferimenti', eyebrow: 'DATI VERIFICATI', title: 'SEDI E CONTATTI.',
      content: <dl className="cbv1-org__facts">
        <dt>Organizzazione</dt><dd>{organization.subtype === 'cai_section' ? 'Sezione CAI' : 'Sottosezione CAI'}</dd>
        {office && <><dt>Sede dichiarata</dt><dd>{office}</dd></>}
        {region && <><dt>Regione dichiarata</dt><dd>{region}</dd></>}
        {contacts.map(contact => <div key={contact.type + contact.value} className="cbv1-org__fact">
          <dt>{contact.type === 'pec' ? 'PEC' : contact.type === 'email' ? 'Email' : 'Telefono'}</dt>
          <dd>{contact.value}</dd>
        </div>)}
        {organization.quality.gate === 'G0' && <><dt>Provenienza</dt><dd>Anagrafica ufficiale CAI</dd></>}
      </dl>,
    },
    ...(organization.relations?.length ? [{
      id: 'cai-relazioni', eyebrow: 'COLLEGAMENTI', title: 'RUOLI DOCUMENTATI.',
      content: <ul className="cbv1-org__relations">{organization.relations.map((relation, index) =>
        <li key={index}>{relation.type === 'owned_by' ? 'Proprietà' : relation.type === 'managed_by' ? 'Gestione' : relation.type}
          {' · '}{relation.fromId || relation.targetId || relation.toId || 'Fonte verificata'}</li>)}</ul>,
    }] : []),
  ];
  const links = [
    ...(organization.source?.url?.startsWith('https://www.cai.it/') ? [{url:organization.source.url,name:'Anagrafica ufficiale CAI'}] : []),
    ...(organization.verifiedHomepage ? [{ url: organization.verifiedHomepage.url, name: 'Sito ufficiale verificato' }] : []),
    ...(organization.websites ?? []).map(site => ({url: site.url, name: 'Sito dichiarato'})),
    ...(organization.boardLinks ?? []).map(link => ({url: link.url, name: link.name})),
  ].filter(link => /^https:\/\//.test(link.url));
  return <OrganizationTemplate
    kind="cai" title={organization.displayName}
    indexHref={SECTION_BASE} indexLabel="Tutte le sezioni CAI"
    summary={<PublishedRichDescription kind="cai" atlasId={organization.organizationId} description={publishedDescription ?? (organization.description || 'Anagrafica istituzionale del Club Alpino Italiano. Le informazioni sono riportate con la relativa fonte.')}/>}
    logo={logo && <img className="cbv1-org__logo" src={logo.url}
      alt={'Stemma documentato della ' + organization.displayName} />}
    metrics={<p className="cbv1-org__metrics">
      {foundation && <span>Fondata nel {foundation} · </span>}
      {region && <span>{region} · </span>}
      <span>Fonte CAI</span>
    </p>}
    mediaStage={cover ? <figure className="cbv1-org__photo">
      <img src={cover.url} alt={cover.caption || 'Foto documentata di ' + organization.displayName} />
      <figcaption>{cover.caption || organization.displayName} · {cover.author} · {cover.licence}</figcaption>
    </figure> : undefined}
    board={caiBoardToFeed(organization)}
    publishedBoard={(organization.quality.gate==='G1'||organization.quality.gate==='G2') &&
      <OrganizationPublishedBoardSlot kind="cai" atlasId={organization.organizationId}/>}
    sections={sections}
    sourceLinks={<><h3>Canali ufficiali</h3>
      <div className="cbv1-org__links">{links.map(link =>
        <a key={link.url + link.name} href={link.url} rel="noopener noreferrer" target="_blank">{link.name} <AtlasIcon name="arrow-up-right" size={14}/></a>)}</div>
      <p>La data di una notizia non certifica l'apertura delle iscrizioni o lo svolgimento di un evento.</p>
      {PANEL_ENABLED && <ContextualEditorialAdminLink kind="cai" atlasId={organization.organizationId} />}
      {OrganizationClaimRequest && <Suspense fallback={null}><OrganizationClaimRequest kind="cai" atlasId={organization.organizationId}/></Suspense>}
    </>}
  />;
}

function Profile({ organization }: { organization: CaiOrganization }) {
  const publishedDescription = usePublishedDescription('cai', organization.organizationId);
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
        <PublishedRichDescription kind="cai" atlasId={organization.organizationId} className="cb-location-lead" description={publishedDescription ?? (organization.description ||
          'Anagrafica istituzionale verificata. Ulteriori approfondimenti sono in revisione.')}/>
        <DetailMetrics label="Dati della sezione" items={[
          ...(year ? [{ label: 'Anno di fondazione', value: String(year) }] : []),
          ...(region ? [{ label: 'Regione', value: String(region) }] : []),
          { label: 'Fonte', value: 'CAI' }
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
    {PANEL_ENABLED && <ContextualEditorialAdminLink kind="cai" atlasId={organization.organizationId} />}
      {OrganizationClaimRequest && <Suspense fallback={null}><OrganizationClaimRequest kind="cai" atlasId={organization.organizationId}/></Suspense>}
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
  const [sourceProfiles, setSourceProfiles] = useState<CaiOrganization[]>([]);
  const [census, setCensus] = useState<CaiG0Census | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [sourceProfilesLoaded, setSourceProfilesLoaded] = useState(false);
  const [query, setQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(60);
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
  useEffect(() => {
    let active = true;
    fetch(BASE + 'data/atlas/cai-organizations-g0-census-v1.json', { cache: 'no-cache' })
      .then(r => { if (!r.ok) throw new Error('Censimento CAI non disponibile'); return r.json() as Promise<CaiG0Census>; })
      .then(v => {
        if (active && v?.releaseChannel === 'CAI_NATIONAL_533_SOURCE_BROWSE_G0' &&
            v.sourceOnlyCatalogue === true && v.individualG0PagesAllowed === false &&
            v.seoIndexable === false && v.currentG0Verified === 533 &&
            Array.isArray(v.rows) && v.rows.length === 533 &&
            v.rows.every(e => e.qualityGate === 'G0' && e.individualDossierAllowed === false)) {
          setCensus(v);
        }
      }).catch(() => {});
    return () => { active = false; };
  }, []);
  useEffect(() => {
    let active = true;
    fetch(BASE + 'data/atlas/cai-national-source-profiles-v1.json', {cache:'no-cache'})
      .then(r => {if (!r.ok) throw new Error('Anagrafiche non disponibili'); return r.json();})
      .then(v => {
        if (active && v?.schemaVersion === 'CAI_NATIONAL_SOURCE_PROFILES_V1' && Array.isArray(v.entities)) {
          setSourceProfiles(v.entities.filter((e: CaiOrganization) => e.kind === 'organization' &&
            e.subtype === 'cai_section' && e.quality?.gate === 'G0' && e.quality.publishable &&
            !e.quality.seoIndexable && /^org:cai:sezione:[0-9]{4,15}$/.test(e.organizationId) &&
            /^cai-sezione-[0-9]{4,15}$/.test(e.slug) && e.source?.provider === 'cai'));
        }
      }).catch(() => {}).finally(() => { if (active) setSourceProfilesLoaded(true); });
    return () => {active = false;};
  }, []);
  const verifiedEntities = useMemo(() => release.entities.filter(e =>
    e.kind === 'organization' && e.quality?.publishable &&
    (e.quality.gate === 'G1' || e.quality.gate === 'G2') &&
    typeof e.slug === 'string' && /^[a-z0-9-]+$/.test(e.slug)), [release]);
  const entities = useMemo(() => {
    const ids = new Set(verifiedEntities.map(e=>e.organizationId));
    return [...verifiedEntities, ...sourceProfiles.filter(e=>!ids.has(e.organizationId))];
  }, [verifiedEntities, sourceProfiles]);
  const current = slug ? entities.find(e => e.slug === slug || (slug === 'cai-sezione-' + e.sourceIds.cai.codice && e.subtype === 'cai_section')) : null;
  const catalogue = useMemo<CaiListRow[]>(() => {
    const verified = new Map(entities.map(e => [e.organizationId, e]));
    const listed = new Set<string>();
    const rows: CaiListRow[] = [];
    // G0 is a current official *source census*, not an individual dossier.
    // Use the detail page for editorial and source-only profiles; otherwise link to CAI.
    for (const source of census?.rows ?? []) {
      if (listed.has(source.organizationId)) continue;
      listed.add(source.organizationId);
      const full = verified.get(source.organizationId) ?? null;
      rows.push({
        organizationId: source.organizationId,
        displayName: full?.displayName ?? source.displayName,
        region: String(full?.facts?.regionalNameReported?.value ?? source.regionReported ?? '') || null,
        subtype: full?.subtype ?? source.subtype,
        verified: full,
        directoryUrl: source.directoryUrl,
      });
    }
    // Previously verified subsections are independent identities, not G0
    // section records with a guessed parent.
    for (const full of entities) {
      if (listed.has(full.organizationId)) continue;
      rows.push({
        organizationId: full.organizationId, displayName: full.displayName,
        region: String(full.facts?.regionalNameReported?.value ?? '') || null,
        subtype: full.subtype, verified: full,
        directoryUrl: 'https://www.cai.it/sezioni-territoriali/sezioni-e-sottosezioni/',
      });
    }
    return rows.sort((a,b) => a.displayName.localeCompare(b.displayName, 'it'));
  }, [entities, census]);
  const filtered = catalogue.filter(e => e.displayName.toLocaleLowerCase('it')
    .includes(query.toLocaleLowerCase('it')));
  usePageTitle((current?.displayName || 'Sezioni del Club Alpino Italiano') + ' · Cima Becco');
  const basicComplete = useMemo(() => entities.filter(caiHasCompleteBasicProfile).length, [entities]);
  const profileSummary = !loaded || !sourceProfilesLoaded
    ? 'Caricamento delle schede CAI…'
    : !release.isPublished || !sourceProfiles.length
      ? `Repertorio parziale: ${entities.length.toLocaleString('it-IT')} schede disponibili.`
      : `${entities.length.toLocaleString('it-IT')} schede · ${basicComplete.toLocaleString('it-IT')} con recapiti di base completi · ${verifiedEntities.length.toLocaleString('it-IT')} verificate editorialmente.`;
  // Gli indici classic e V1 condividono esattamente questo stesso controllo.
  const filterToolbar = (
    <div className="cbv1-cai__filters">
      <div className="cb-atlas-toolbar">
            <label htmlFor="cai-search">CERCA UNA SEZIONE</label>
            <input id="cai-search" type="search" value={query}
              onChange={e => { setQuery(e.target.value); setVisibleCount(60); }}
              placeholder="Nome della sezione o sottosezione…"/>
            <span>{query.trim() ? `${filtered.length.toLocaleString('it-IT')} ${filtered.length === 1 ? 'risultato' : 'risultati'} · ` : ''}{profileSummary}</span>
          </div>
    </div>
  );
  const v1Enabled = typeof document !== 'undefined' &&
    document.documentElement.classList.contains('cb-cimabecco-v1');
  if (v1Enabled && !slug) {
    const rows = filtered.slice(0, visibleCount).map(o => {
      const emblem = o.verified
        ? verifiedVisuals(o.verified.media).find(m =>
          m.kind === 'institutional_logo' || m.kind === 'coat_of_arms')
        : undefined;
      const verified = o.verified;
      const directory = o.directoryUrl;
      const validDirectory = directory.startsWith('https://www.cai.it/') ||
        directory.startsWith('https://cai.it/') ? directory
        : 'https://www.cai.it/sezioni-territoriali/sezioni-e-sottosezioni/';
      return {
        id: o.organizationId,
        name: o.displayName,
        region: o.region,
        isSubsection: o.subtype === 'cai_subsection',
        gate: verified ? verified.quality.gate as 'G0' | 'G1' | 'G2' : 'G0' as const,
        href: verified ? SECTION_BASE + verified.slug + '/' : validDirectory,
        external: !verified,
        completeBasic: verified ? caiHasCompleteBasicProfile(verified) : false,
        emblem: emblem ? { url: emblem.url,
          caption: [emblem.author, emblem.licence].filter(Boolean).join(' · ') } : undefined,
      };
    });
    return <CaiIndexV1
      items={rows}
      totalFiltered={filtered.length}
      profileSummary={profileSummary}
      loaded={loaded}
      filters={filterToolbar}
      onLoadMore={visibleCount < filtered.length
        ? () => setVisibleCount(n => n + 60) : undefined}
      remaining={Math.max(0, filtered.length - visibleCount)}
    />;
  }

  // I profili anagrafici G0 hanno pagine consultabili, ma non dossier editoriali.
  if (current && v1Enabled) {
    return <ProfileV1 key={current.organizationId} organization={current}/>;
  }
  return <div className="cb-atlas-page">
    <SiteHeader sticky/>
    <main className={slug ? 'cb-atlas-shell cb-atlas-shell--detail' : 'cb-atlas-shell'}>
      {current ? <Profile key={current.organizationId} organization={current}/> : slug ?
        <section className="cb-atlas-empty">
          <h1>Scheda non disponibile</h1>
          <p>La sezione non ha ancora superato i controlli d'identità e qualità, oppure l'URL non è valido.</p>
          <a href={SECTION_BASE}>Esplora le sezioni CAI</a>
        </section> : <>
          <div className="cb-atlas-overline">CIMA BECCO / TERRITORIO / CAI</div>
          <div className="cb-atlas-intro">
            <div><span className="cb-atlas-eyebrow">SEZIONI E SOTTOSEZIONI</span>
              <h1>CHI FA VIVERE LA MONTAGNA.</h1>
              <p>Repertorio nazionale delle sezioni del Club Alpino Italiano. Le sezioni del repertorio sono censite
                nella fonte CAI, ma i loro dettagli rimangono in verifica; le sezioni documentate hanno una scheda
                Cima Becco autonoma. Le sottosezioni non vengono associate per vicinanza geografica.</p>
            </div>
          </div>
          {filterToolbar}
          <div className="cb-atlas-grid">{filtered.slice(0, visibleCount).map((o, i) =>
            o.verified ?
              <a key={o.organizationId} className="cb-atlas-card" href={SECTION_BASE + o.verified.slug + '/'}>
                <span className="cb-atlas-card-count">{String(i + 1).padStart(2, '0')}</span>
                <span className="cb-atlas-kind">
                  {o.subtype === 'cai_subsection' ? 'SOTTOSEZIONE CAI' : 'SEZIONE CAI'}
                  
                </span>
                {verifiedVisuals(o.verified.media).find(m => m.kind === 'institutional_logo')?.url &&
                  <img className="cb-atlas-card-photo"
                    src={verifiedVisuals(o.verified.media).find(m => m.kind === 'institutional_logo')?.url}
                    alt="" loading="lazy"/>}
                <h2>{o.displayName}</h2>
                {o.region && <strong>{o.region}</strong>}
                <span className="cb-atlas-card-go">{caiHasCompleteBasicProfile(o.verified) ? 'RECAPITI DI BASE COMPLETI' : o.verified.quality.gate === 'G0' ? 'SCHEDA ANAGRAFICA' : 'SCHEDA VERIFICATA'} <AtlasIcon name="arrow-up-right" size={14}/></span>
              </a> :
              <div key={o.organizationId} className="cb-atlas-card">
                <span className="cb-atlas-card-count">{String(i + 1).padStart(2, '0')}</span>
                <span className="cb-atlas-kind">SEZIONE CAI</span>
                <h2>{o.displayName}</h2>
                {o.region && <strong>{o.region}</strong>}
                <p className="cb-location-muted-note">Identità censita nella directory CAI. Sede, attività e
                  collegamenti in attesa di verifica indipendente: nessuna scheda dettagliata ancora pubblicata.</p>
                <a className="cb-atlas-card-go" href={o.directoryUrl} target="_blank"
                  rel="noopener noreferrer">CONSULTA IL REPERTORIO CAI <AtlasIcon name="arrow-up-right" size={14}/></a>
              </div>)}</div>
          {filtered.length > visibleCount && <div className="cb-atlas-toolbar">
            <button type="button" onClick={() => setVisibleCount(n => n + 60)}>
              MOSTRA ALTRE SEZIONI ({filtered.length - visibleCount} rimaste)
            </button>
          </div>}
          {!filtered.length && <section className="cb-atlas-empty">
            <h2>{loaded ? 'Nessuna sezione corrisponde alla ricerca.' : 'Caricamento catalogo…'}</h2>
            <p>Le schede individuali si basano su fonti documentate.</p>
          </section>}
        </>}
    </main>
    <SiteFooter/>
  </div>;
}
