import { useEffect, useId, useState } from 'react';
import { gymBoardRegistrationUrl, readPublishedGymBoard, type GymBoardPost, type GymBoardResult } from '../lib/gymPublicBoard';
import './GymPublicBoard.scss';

type GymBoardView = GymBoardResult | { state: 'loading' };
const localDate = new Intl.DateTimeFormat('it-IT', { dateStyle: 'medium', timeZone: 'Europe/Rome' });
const localSession = new Intl.DateTimeFormat('it-IT', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Rome' });
const price = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' });

function labelDate(value: string, formatter: Intl.DateTimeFormat): string | null {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : formatter.format(date);
}

function Course({ post }: { post: GymBoardPost }) {
  const cancelled = post.course_status === 'cancelled';
  const registration = !cancelled && gymBoardRegistrationUrl(post.registration_url);
  const fee = post.fee_currency === 'EUR' && Number.isInteger(post.fee_minor) && post.fee_minor != null && post.fee_minor >= 0
    ? (post.fee_minor === 0 ? 'Gratuito' : price.format(post.fee_minor / 100)) : null;
  return <article className="gym-board__item">
    <h4>{post.title}</h4>
    {cancelled && <strong className="gym-board__cancelled">Corso annullato</strong>}
    {post.summary && <p>{post.summary}</p>}
    {post.body !== post.summary && <p className="gym-board__body">{post.body}</p>}
    <dl className="gym-board__facts">
      {post.location_kind && <div><dt>Attività</dt><dd>{post.location_kind === 'outdoors' ? 'In ambiente' : 'In palestra'}</dd></div>}
      {post.location_name && <div><dt>Luogo</dt><dd>{post.location_name}</dd></div>}
      {post.meeting_point && <div><dt>Ritrovo</dt><dd>{post.meeting_point}</dd></div>}
      {post.discipline && <div><dt>Disciplina</dt><dd>{post.discipline}</dd></div>}
      {post.level && <div><dt>Livello</dt><dd>{post.level}</dd></div>}
      {Number.isInteger(post.capacity) && <div><dt>Posti totali</dt><dd>{post.capacity}</dd></div>}
      {fee && <div><dt>Quota del corso</dt><dd>{fee}</dd></div>}
    </dl>
    {(post.cima_org_course_sessions?.length ?? 0) > 0 && <ul aria-label="Sessioni del corso">
      {post.cima_org_course_sessions?.map(({ starts_at, ends_at, meeting_point }) => {
        const start = labelDate(starts_at, localSession);
        const end = labelDate(ends_at, localSession);
        if (!start || !end) return null;
        return <li key={starts_at}><time dateTime={starts_at}>{start}</time> fino a <time dateTime={ends_at}>{end}</time>
          {meeting_point ? ` · ${meeting_point}` : null}</li>;
      })}
    </ul>}
    {registration && <a className="gym-board__registration" href={registration} target="_blank" rel="noopener noreferrer">
      Iscrizioni sul sito dell’organizzatore
    </a>}
  </article>;
}

function News({ post }: { post: GymBoardPost }) {
  const published = labelDate(post.published_at, localDate);
  return <article className="gym-board__item">
    {published && <time dateTime={post.published_at}>{published}</time>}
    <h4>{post.title}</h4>
    {post.summary && <p>{post.summary}</p>}
    {post.body !== post.summary && <p className="gym-board__body">{post.body}</p>}
  </article>;
}

export function GymPublicBoard({ gymId }: { gymId: string }) {
  const id = useId();
  const [snapshot, setSnapshot] = useState<{ gymId: string; value: GymBoardView } | null>(null);
  const view: GymBoardView = snapshot?.gymId === gymId ? snapshot.value : { state: 'loading' };
  useEffect(() => {
    const controller = new AbortController();
    void readPublishedGymBoard(gymId, controller.signal).then(result => {
      if (!controller.signal.aborted) setSnapshot({ gymId, value: result });
    });
    return () => controller.abort();
  }, [gymId]);
  const status = view.state === 'loading' ? 'Caricamento…'
    : view.state === 'not_ready' ? 'Bacheca non ancora attiva per questa scheda.'
    : view.state === 'unavailable' ? 'Bacheca momentaneamente non disponibile.' : null;
  const news = view.state === 'ready' ? view.news : [];
  const courses = view.state === 'ready' ? view.courses : [];
  return <div className="gym-board" aria-busy={view.state === 'loading'} aria-live="polite">
    <section aria-labelledby={`${id}-news`} className="gym-board__section">
      <h3 id={`${id}-news`}>News</h3>
      {status ? <p>{status}</p> : news.length ? news.map(post => <News post={post} key={post.id} />)
        : <p>Nessuna notizia pubblicata al momento.</p>}
    </section>
    <section aria-labelledby={`${id}-courses`} className="gym-board__section">
      <h3 id={`${id}-courses`}>Corsi</h3>
      {status ? <p>{status}</p> : courses.length ? courses.map(post => <Course post={post} key={post.id} />)
        : <p>Nessun corso in programma pubblicato al momento.</p>}
    </section>
  </div>;
}
