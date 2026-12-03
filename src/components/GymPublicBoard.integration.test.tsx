import { createServer, request } from 'node:http';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GymPublicBoard } from './GymPublicBoard';

const enabled = import.meta.env.VITE_GYM_BOARD_CI_INTEGRATION === 'true';

describe.runIf(enabled)('GymPublicBoard against ephemeral PostgREST and PostgreSQL', () => {
  // Emulate only the Supabase REST path prefix; no production URL or real credential is used.
  const proxy = createServer((incoming, outgoing) => {
    const path = incoming.url ?? '';
    if (incoming.method !== 'GET' || !path.startsWith('/rest/v1/cima_org_posts?')) {
      outgoing.writeHead(404).end();
      return;
    }
    const upstream = request({ hostname: '127.0.0.1', port: 39170, method: 'GET', path: path.slice('/rest/v1'.length),
      headers: { accept: 'application/json' } }, response => {
      outgoing.writeHead(response.statusCode ?? 502, { 'content-type': 'application/json' });
      response.pipe(outgoing);
    });
    upstream.on('error', () => outgoing.writeHead(502).end());
    upstream.end();
  });
  beforeAll(async () => {
    await new Promise<void>((resolve, reject) => {
      proxy.once('error', reject);
      proxy.listen(39171, '127.0.0.1', resolve);
    });
  });
  afterAll(async () => {
    cleanup();
    await new Promise<void>((resolve, reject) => proxy.close(error => error ? reject(error) : resolve()));
  });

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
