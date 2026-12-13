import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GymPublicBoard } from './GymPublicBoard';
import { gymBoardRegistrationUrl, readPublishedGymBoard, type GymBoardPost } from '../lib/gymPublicBoard';

vi.mock('../lib/gymPublicBoard', async importOriginal => {
  const real = await importOriginal<typeof import('../lib/gymPublicBoard')>();
  return { ...real, readPublishedGymBoard: vi.fn() };
});
const read = vi.mocked(readPublishedGymBoard);
const news: GymBoardPost = {
  id: 'news-1', title: 'Avviso di prova', summary: 'Una novità', body: 'Testo di prova', post_type: 'news',
  published_at: '2026-12-01T10:00:00Z',
};
const course: GymBoardPost = {
  id: 'course-1', title: 'Corso panoramico di prova', summary: null, body: 'Una sessione in ambiente', post_type: 'course',
  published_at: '2026-12-01T10:00:00Z', location_kind: 'outdoors', location_name: 'Falesia di prova', level: 'Base',
  capacity: 6, fee_minor: 0, fee_currency: 'EUR', registration_url: 'https://example.test/booking', course_status: 'scheduled',
  cima_org_course_sessions: [{ starts_at: '2027-01-03T08:00:00Z', ends_at: '2027-01-03T12:00:00Z', timezone: 'Europe/Rome', meeting_point: 'Ritrovo di prova' }],
};

afterEach(() => {
  cleanup();
  read.mockReset();
});

describe('GymPublicBoard', () => {
  it('shows both sections transparently when the schema/feed is not available', async () => {
    read.mockResolvedValue({ state: 'not_ready' });
    render(<GymPublicBoard gymId="it-gym-0001" />);
    expect(screen.getByRole('heading', { name: 'News' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Corsi' })).toBeTruthy();
    expect(await screen.findAllByText('Bacheca non ancora attiva per questa scheda.')).toHaveLength(2);
    expect(screen.queryByText(/nessun( corso|a notizia)/i)).toBeNull();
  });

  it('renders actual returned items as plain text with time, price and safe enrollment link', async () => {
    read.mockResolvedValue({ state: 'ready', news: [news], courses: [course] });
    render(<GymPublicBoard gymId="it-gym-0001" />);
    const section = screen.getByRole('region', { name: 'Corsi' });
    expect(await screen.findByText('Avviso di prova')).toBeTruthy();
    expect(within(section).getByText('In ambiente')).toBeTruthy();
    expect(within(section).getByText('Gratuito')).toBeTruthy();
    expect(within(section).getByText(/Ritrovo di prova/)).toBeTruthy();
    expect(within(section).getByRole('link').getAttribute('href')).toBe('https://example.test/booking');
    expect(read).toHaveBeenCalledWith('it-gym-0001', expect.any(AbortSignal));
  });

  it('omits enrollment for cancelled courses and rejects non-HTTPS/credential links', async () => {
    read.mockResolvedValue({ state: 'ready', news: [], courses: [{ ...course, course_status: 'cancelled' }] });
    render(<GymPublicBoard gymId="it-gym-0002" />);
    expect(await screen.findByText('Corso annullato')).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
    expect(gymBoardRegistrationUrl('javascript:alert(1)')).toBeNull();
    expect(gymBoardRegistrationUrl('https://secret:token@example.test/booking')).toBeNull();
  });

  it('does not present content from the previous gym when changing dossier', async () => {
    read.mockResolvedValueOnce({ state: 'ready', news: [news], courses: [] });
    read.mockResolvedValueOnce({ state: 'ready', news: [], courses: [] });
    const mounted = render(<GymPublicBoard gymId="it-gym-0001" />);
    expect(await screen.findByText(news.title)).toBeTruthy();
    mounted.rerender(<GymPublicBoard gymId="it-gym-0002" />);
    expect(screen.queryByText(news.title)).toBeNull();
    expect(await screen.findByText('Nessuna notizia pubblicata al momento.')).toBeTruthy();
  });
});
