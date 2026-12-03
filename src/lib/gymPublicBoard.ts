import { SUPABASE_CONFIGURED, supabase } from './api';

export type GymBoardSession = { starts_at: string; ends_at: string; timezone: 'Europe/Rome'; meeting_point: string | null };
export type GymBoardPost = {
  id: string;
  title: string;
  summary: string | null;
  body: string;
  published_at: string;
  post_type: 'news' | 'course';
  location_kind?: 'on_site' | 'outdoors';
  location_name?: string | null;
  meeting_point?: string | null;
  discipline?: string | null;
  level?: string | null;
  capacity?: number | null;
  fee_minor?: number | null;
  fee_currency?: 'EUR' | null;
  registration_url?: string | null;
  course_status?: 'scheduled' | 'cancelled';
  cima_org_course_sessions?: GymBoardSession[];
};
export type GymBoardResult =
  | { state: 'not_ready' | 'unavailable' }
  | { state: 'ready'; news: GymBoardPost[]; courses: GymBoardPost[] };

const NEWS_FIELDS = 'id,title,summary,body,published_at,post_type';
const COURSE_FIELDS = `${NEWS_FIELDS},location_kind,location_name,meeting_point,discipline,level,capacity,fee_minor,fee_currency,registration_url,course_status,cima_org_course_sessions!inner(starts_at,ends_at,timezone,meeting_point)`;
const SCHEMA_NOT_READY = new Set(['42P01', 'PGRST205', 'PGRST200']);
export const isValidGymBoardId = (gymId: string): boolean => /^it-gym-[0-9]+$/.test(gymId);
export function gymBoardRegistrationUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export async function readPublishedGymBoard(gymId: string, signal: AbortSignal): Promise<GymBoardResult> {
  if (!SUPABASE_CONFIGURED || !isValidGymBoardId(gymId)) return { state: 'not_ready' };
  const now = new Date().toISOString();
  const scope = (fields: string) => supabase.from('cima_org_posts').select(fields)
    .eq('kind', 'gym').eq('atlas_id', gymId).eq('status', 'published').lte('published_at', now);
  try {
    const [news, courses] = await Promise.all([
      scope(NEWS_FIELDS).eq('post_type', 'news')
        .order('published_at', { ascending: false }).order('id', { ascending: true })
        .limit(6).abortSignal(signal),
      scope(COURSE_FIELDS).eq('post_type', 'course').in('course_status', ['scheduled', 'cancelled'])
        .gte('cima_org_course_sessions.ends_at', now)
        .order('starts_at', { referencedTable: 'cima_org_course_sessions', ascending: true })
        .order('published_at', { ascending: false }).order('id', { ascending: true })
        .limit(12).abortSignal(signal),
    ]);
    const error = news.error ?? courses.error;
    if (error) return { state: SCHEMA_NOT_READY.has(error.code) ? 'not_ready' : 'unavailable' };
    // These are explicit projections of the SQL contract, without account or moderation columns.
    return {
      state: 'ready',
      news: (news.data ?? []) as unknown as GymBoardPost[],
      courses: ((courses.data ?? []) as unknown as GymBoardPost[]).sort((a, b) => {
        const first = (p: GymBoardPost) => p.cima_org_course_sessions?.[0]?.starts_at ?? '';
        return first(a).localeCompare(first(b)) || a.id.localeCompare(b.id);
      }),
    };
  } catch {
    return { state: 'unavailable' };
  }
}
