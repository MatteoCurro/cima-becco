import { useEffect, useId, useState } from 'react';
import { SUPABASE_CONFIGURED, supabase } from '../lib/api';
import type { PublishedBoardScope } from './OrganizationPublishedBoardSlot';
import {EditorContentView} from '../lib/editorContentRender';
import {readNewsBodyV1} from '../lib/newsBodyV1';
import './organizationPublishedBoard.css';

const BOARD_CHANGED = 'cb-organization-board-public-changed';
const timezone = 'Europe/Rome';
const dayFormat = new Intl.DateTimeFormat('it-IT', { dateStyle: 'medium', timeZone: timezone });
const timeFormat = new Intl.DateTimeFormat('it-IT', { dateStyle: 'medium', timeStyle: 'short', timeZone: timezone });
const euro = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' });
const heroName = /^[a-z0-9]+(?:-[a-z0-9]+)*\.(?:webp|jpe?g|png)$/;
type Session = { starts_at: string; ends_at: string; timezone: 'Europe/Rome' };
type BoardItem = {
  id: string;
  post_type: 'news' | 'course';
  title: string;
  body: string;
  body_v1?: unknown;
  published_at: string;
  hero_media_id: string | null;
  course_environment: string | null;
  location_name: string | null;
  location_country_code: string | null;
  location_municipality: string | null;
  location_admin_area: string | null;
  fee_minor: number | null;
  fee_currency: 'EUR' | null;
  places_available: number | null;
  sessions: Session[];
};

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const boundedText = (value: unknown, max: number): value is string => typeof value === 'string' && !!value.trim() && value.length <= max;
const maybeText = (value: unknown, max: number): value is string | null => value === null || boundedText(value, max);
const count = (value: unknown, max: number): value is number | null => value === null || (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= max);
const instant = (value: unknown): value is string => typeof value === 'string' && value.length <= 40 &&
  /(?:Z|[+-]\d{2}:\d{2})$/i.test(value) && Number.isFinite(Date.parse(value));

function isSession(value: unknown): value is Session {
  return isRecord(value) && value.timezone === timezone && instant(value.starts_at) && instant(value.ends_at) &&
    Date.parse(value.starts_at) < Date.parse(value.ends_at);
}

function isBoardItem(value: unknown): value is BoardItem {
  if (!isRecord(value) || typeof value.id !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value.id)) return false;
  return (value.post_type === 'news' || value.post_type === 'course') &&
    boundedText(value.title, 180) && boundedText(value.body, 20000) && instant(value.published_at) &&
    (value.hero_media_id === null || (typeof value.hero_media_id === 'string' && heroName.test(value.hero_media_id))) &&
    (value.course_environment === null || value.course_environment === 'indoor' || value.course_environment === 'ambiente') &&
    maybeText(value.location_name, 250) && maybeText(value.location_country_code, 2) &&
    maybeText(value.location_municipality, 150) && maybeText(value.location_admin_area, 100) &&
    count(value.fee_minor, 100000000) && (value.fee_minor === null ? value.fee_currency === null : value.fee_currency === 'EUR') &&
    count(value.places_available, 100000) && Array.isArray(value.sessions) && value.sessions.every(isSession) &&
    (value.post_type === 'news' ? value.sessions.length === 0 : value.sessions.length >= 1 && value.sessions.length <= 6);
}

function PublishedBody({item}:{item:BoardItem}) {
  if(item.post_type==='news'&&item.body_v1!=null){
    try{
      const body=readNewsBodyV1(item.body_v1);
      return <div className="cb-news-rich-body"><EditorContentView value={body}/></div>;
    }catch{
      return <p className="cbv1-org__text cbv1-organization-published__body">Formato del testo non disponibile.</p>;
    }
  }
  return <p className="cbv1-org__text cbv1-organization-published__body">{item.body}</p>;
}

function CourseDetails({ item }: { item: BoardItem }) {
  const town = [item.location_municipality, item.location_admin_area, item.location_country_code].filter(Boolean).join(', ');
  const place = [item.location_name, town].filter(Boolean).join(' · ');
  return <>
    <dl className="cbv1-organization-published__facts">
      {item.course_environment && <div><dt>Tipo</dt><dd>{item.course_environment === 'indoor' ? 'Indoor' : 'In ambiente'}</dd></div>}
      {place && <div><dt>Luogo</dt><dd>{place}</dd></div>}
      <div><dt>Prezzo</dt><dd>{item.fee_minor === null ? 'Non comunicato' : euro.format(item.fee_minor / 100)}</dd></div>
      <div><dt>Posti disponibili</dt><dd>{item.places_available === null ? 'Non comunicati' : item.places_available}</dd></div>
    </dl>
    <p>Sessioni · orari locali ({timezone})</p>
    <ul className="cbv1-organization-published__sessions">
      {item.sessions.map(session => <li key={session.starts_at}>
        <time dateTime={session.starts_at}>{timeFormat.format(new Date(session.starts_at))}</time>
        {' – '}
        <time dateTime={session.ends_at}>{timeFormat.format(new Date(session.ends_at))}</time>
      </li>)}
    </ul>
  </>;
}

export function OrganizationPublishedBoard({ kind, atlasId, renderHero }: PublishedBoardScope) {
  const titleId = useId();
  const [items, setItems] = useState<BoardItem[]>([]);
  useEffect(() => {
    if (!SUPABASE_CONFIGURED || import.meta.env.VITE_ORG_BOARD_PUBLICATION_ENABLED !== 'true') return;
    if (!(kind === 'gym' ? /^it-gym-[0-9]+$/ : /^org:cai:(sezione|sottosezione):[a-zA-Z0-9-]+$/).test(atlasId)) return;
    let active: AbortController | null = null;
    const refresh = async () => {
      active?.abort();
      const request = new AbortController();
      active = request;
      setItems([]);
      try {
        const { data, error } = await supabase.rpc('cima_org_read_published_board', { p_kind: kind, p_atlas_id: atlasId }).abortSignal(request.signal);
        if (!request.signal.aborted && !error && Array.isArray(data) && data.length <= 12 && data.every(isBoardItem) &&
          new Set(data.map(item => item.id)).size === data.length) setItems(data);
      } catch {
        // No stale public content on an unavailable or interrupted read.
      }
    };
    const focus = () => { if (!document.hidden) void refresh(); };
    const changed = (event: Event) => {
      const detail: unknown = (event as CustomEvent<unknown>).detail;
      if (isRecord(detail) && detail.kind === kind && detail.atlasId === atlasId) void refresh();
    };
    window.addEventListener('focus', focus);
    document.addEventListener('visibilitychange', focus);
    window.addEventListener(BOARD_CHANGED, changed);
    void refresh();
    return () => {
      active?.abort();
      window.removeEventListener('focus', focus);
      document.removeEventListener('visibilitychange', focus);
      window.removeEventListener(BOARD_CHANGED, changed);
    };
  }, [kind, atlasId]);
  useEffect(()=>{
    if(!/^#bacheca-[a-f0-9-]+$/i.test(window.location.hash))return;
    document.getElementById(window.location.hash.slice(1))?.scrollIntoView({block:'start'});
  },[items]);
  if (!items.length) return null;
  return <section className="cbv1-dossier__section cbv1-organization-published" aria-labelledby={titleId}>
    <h2 id={titleId}>Bacheca dell’organizzazione</h2>
    <div className="cbv1-dossier__section-body cbv1-feed">
      {items.map(item => <article id={'bacheca-'+item.id} className="cbv1-feed__item" key={item.id}>
        <p className="cbv1-dossier__eyebrow">{item.post_type === 'course' ? 'Corso' : 'Notizia'}</p>
        <h3><a href={import.meta.env.BASE_URL+(item.post_type==='course'?'corsi/':'news/')+'?contenuto='+encodeURIComponent(item.id)}>{item.title}</a></h3>
        <p className="cbv1-feed__date">Pubblicato il <time dateTime={item.published_at}>{dayFormat.format(new Date(item.published_at))}</time></p>
        {kind === 'gym' && item.hero_media_id && renderHero?.(item.hero_media_id)}
        <PublishedBody item={item}/>
        {item.post_type === 'course' && <CourseDetails item={item}/>}
      </article>)}
    </div>
  </section>;
}
