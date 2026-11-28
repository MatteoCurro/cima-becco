import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { PublicProfilePage } from './PublicProfilePage';

const mock = vi.hoisted(() => ({
  from: vi.fn(),
  fetchCommunityRoutes: vi.fn(async () => []),
}));

vi.mock('../lib/api', () => ({
  SUPABASE_CONFIGURED: true,
  supabase: { from: mock.from },
  fetchCommunityRoutes: mock.fetchCommunityRoutes,
}));
vi.mock('../lib/pageTitle', () => ({ usePageTitle: vi.fn() }));
vi.mock('./SiteChrome', () => ({
  SiteHeader: () => <header>Header</header>,
  SiteFooter: () => <footer>Footer</footer>,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.location.hash = '';
});

describe('public profile privacy', () => {
  it('reads only an opted-in public projection; never enumerates private accounts', async () => {
    window.location.hash = '#profilo/rocky';
    mock.from.mockImplementation((table: string) => {
      if (table === 'cima_public_profiles') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    display_name: 'rocky',
                    user_id: '00000000-0000-0000-0000-000000000001',
                    bio: 'Arrampico.',
                    show_saved_routes: false,
                  },
                  error: null,
                }),
              }),
            }),
          }),
        };
      }
      throw new Error('Unexpected read of ' + table);
    });

    render(<PublicProfilePage />);
    await screen.findByRole('heading', { name: 'rocky' });
    expect(screen.getByText('Arrampico.')).toBeTruthy();
    expect(mock.from).toHaveBeenCalledWith('cima_public_profiles');
    expect(mock.from).not.toHaveBeenCalledWith('profiles');
    expect(mock.from).not.toHaveBeenCalledWith('cima_public_saved_routes');
    expect(mock.fetchCommunityRoutes).not.toHaveBeenCalled();
  });

  it('does not disclose a profile not explicitly made public', async () => {
    window.location.hash = '#profilo/privato';
    mock.from.mockImplementation((table: string) => {
      if (table !== 'cima_public_profiles') throw new Error('Unexpected table');
      return {
        select: () => ({
          eq: () => ({
            eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
          }),
        }),
      };
    });
    render(<PublicProfilePage />);
    await screen.findByRole('heading', { name: 'QUI NON C’È NESSUNO. ANCORA.' });
    expect(mock.from).toHaveBeenCalledTimes(1);
    expect(mock.from).not.toHaveBeenCalledWith('profiles');
  });

  it('rejects malformed public handles without querying user records', async () => {
    window.location.hash = '#profilo/%E0%A4%A';
    render(<PublicProfilePage />);
    await screen.findByRole('heading', { name: 'QUI NON C’È NESSUNO. ANCORA.' });
    expect(mock.from).not.toHaveBeenCalled();
  });
});
