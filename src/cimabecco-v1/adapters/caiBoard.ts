import type { OrganizationFeedItem, OrganizationFeedKind } from '../OrganizationFeed';

/** Soltanto dati già rilasciati e verificati dall'importatore CAI: nessuna fetch o scrittura. */
export type CaiBoardSource = {
  boardItems?: readonly {
    id: string;
    title: string;
    sourceUrl: string;
    category: 'news' | 'course_announcement' | 'activity_announcement';
    publishedAt?: string | null;
    publishedOn?: string | null;
    startsAt?: string | null;
    endsAt?: string | null;
  }[];
  courseListings?: readonly {
    id: string;
    title: string;
    sourceUrl: string;
    startsOn: string;
    datePrecision: 'day';
    registrationStatus: 'unverified';
  }[];
};
const toDay = (value?: string | null): string | undefined =>
  value && /^\d{4}-\d{2}-\d{2}$/.test(value.slice(0, 10)) ? value.slice(0, 10) : undefined;
const categoryOf = (category: 'news' | 'course_announcement' | 'activity_announcement'): OrganizationFeedKind =>
  category === 'course_announcement' ? 'course' : category === 'activity_announcement' ? 'activity' : 'news';
const sourceUrl = (value: string): string | undefined => /^https:\/\/[^/]+\//i.test(value) ? value : undefined;

const sourceKey = (url: string): string => url.replace(/%[\da-f]{2}/gi, code => code.toUpperCase());

/**
 * Un unico feed editorialmente ordinato. Un corso e il suo annuncio sullo stesso
 * URL non generano due card. Le date del corso rimangono date d'inizio e non
 * vengono presentate come date di pubblicazione.
 */
export function caiBoardToFeed(source: CaiBoardSource, limit = 24): OrganizationFeedItem[] {
  const bySource = new Map<string, OrganizationFeedItem>();
  for (const article of source.boardItems ?? []) {
    const url = sourceUrl(article.sourceUrl);
    const published = toDay(article.publishedAt ?? article.publishedOn);
    const starts = toDay(article.startsAt);
    if (!url || !article.title.trim() || (!published && !starts)) continue;
    bySource.set(sourceKey(url), {
      id: article.id,
      title: article.title,
      kind: categoryOf(article.category),
      sourceUrl: url,
      ...(published ? { publishedAt: published } : {}),
      ...(starts ? { startsAt: starts } : {}),
    });
  }
  for (const course of source.courseListings ?? []) {
    const url = sourceUrl(course.sourceUrl);
    const starts = toDay(course.startsOn);
    if (!url || !starts || !course.title.trim()) continue;
    const previous = bySource.get(sourceKey(url));
    bySource.set(sourceKey(url), {
      id: previous?.id ?? course.id,
      title: previous?.title ?? course.title,
      kind: 'course',
      sourceUrl: url,
      ...(previous?.publishedAt ? { publishedAt: previous.publishedAt } : {}),
      startsAt: starts,
      excerpt: 'Data indicata dalla sezione. Programma e iscrizioni da verificare direttamente alla fonte.',
    });
  }
  return [...bySource.values()].sort((a, b) => {
    // Confrontiamo solo date di pubblicazione fra notizie; altrimenti data
    // più recente disponibile. La doppia etichettatura resta esplicita nella UI.
    const dateA = a.publishedAt ?? a.startsAt ?? '';
    const dateB = b.publishedAt ?? b.startsAt ?? '';
    return dateB.localeCompare(dateA) || a.title.localeCompare(b.title, 'it');
  }).slice(0, Math.max(0, limit));
}
