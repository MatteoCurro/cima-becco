import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { GymPublicBoard } from './GymPublicBoard';

const enabled = import.meta.env.VITE_GYM_BOARD_CI_INTEGRATION === 'true';

describe.runIf(enabled)('GymPublicBoard against ephemeral PostgREST and PostgreSQL', () => {
  afterEach(cleanup);

  it('renders actual database published rows, never drafts, other gyms or expired courses', async () => {
    render(<GymPublicBoard gymId="it-gym-9001" />);
    const news = screen.getByRole('region', { name: 'News' });
    const courses = screen.getByRole('region', { name: 'Corsi' });
    expect(await within(news).findByText('Notizia pubblicata CI')).toBeTruthy();
    expect(await within(courses).findByText('Corso futuro pubblicato CI')).toBeTruthy();
    expect(within(courses).getByRole('link').getAttribute('href')).toBe('https://example.test/booking');
    expect(screen.queryByText('Bozza invisibile CI')).toBeNull();
    expect(screen.queryByText('Altra palestra CI')).toBeNull();
    expect(screen.queryByText('Corso già terminato CI')).toBeNull();
  });
});
