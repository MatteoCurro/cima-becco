import { AtlasIcon } from '../components/AtlasIcon';
/** Bacheca unificata CAI / palestre: presentazione, non importatore. */
export type OrganizationFeedKind = 'news' | 'course' | 'event' | 'activity';
export type OrganizationFeedItem = {
  id: string;
  kind: OrganizationFeedKind;
  title: string;
  excerpt?: string;
  sourceUrl?: string;
  publishedAt?: string | null;
  startsAt?: string | null;
  publishedLabel?: string;
  startsLabel?: string;
};
const kindLabel: Record<OrganizationFeedKind, string> = {
  news: 'NOTIZIA',
  course: 'CORSO',
  event: 'EVENTO',
  activity: 'ATTIVITÀ',
};

export function OrganizationFeed({
  items,
  emptyMessage = 'Nessuna notizia verificata disponibile.',
}: {
  items: readonly OrganizationFeedItem[];
  emptyMessage?: string;
}) {
  if (items.length === 0) return <p className="cbv1-feed__empty">{emptyMessage}</p>;
  return (
    <div className="cbv1-feed" aria-label="Notizie, corsi ed eventi">
      {items.map((item) => {
        const safeSource = item.sourceUrl && /^https?:\/\//i.test(item.sourceUrl) ? item.sourceUrl : null;
        return (
          <article key={item.id} className="cbv1-feed__item">
            <span className="cbv1-dossier__eyebrow">{kindLabel[item.kind]}</span>
            <h3>{safeSource ? (
              <a href={safeSource} rel="noopener noreferrer" target="_blank">{item.title} <AtlasIcon name="arrow-up-right" size={14}/></a>
            ) : item.title}</h3>
            {item.excerpt && <p>{item.excerpt}</p>}
            {item.publishedAt && (
              <p className="cbv1-feed__date">Pubblicato: <time dateTime={item.publishedAt}>{item.publishedLabel || item.publishedAt}</time></p>
            )}
            {item.startsAt && (
              <p className="cbv1-feed__date">Inizio attività: <time dateTime={item.startsAt}>{item.startsLabel || item.startsAt}</time></p>
            )}
          </article>
        );
      })}
    </div>
  );
}
