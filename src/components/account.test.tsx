import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { ApiError } from '../lib/api';
import type { AuthUser } from '../lib/auth';

const USER: AuthUser = {
  id: 'u1',
  username: 'ridge_runner',
  email: 'ridge@example.com',
  providers: ['google'],
  avatarUrl: null,
  createdAt: '2026-03-02T00:00:00Z',
  isAdmin: false,
};

const auth = vi.hoisted(() => ({
  changeUsername: vi.fn(),
  deleteAccount: vi.fn(),
  logOut: vi.fn(),
  removeAvatar: vi.fn(),
  uploadAvatar: vi.fn(),
  changePassword: vi.fn(),
  deleteMyRoute: vi.fn(),
}));
vi.mock('../lib/auth', () => ({ ...auth, useAuthUser: () => USER }));
vi.mock('../lib/myRoutes', () => ({
  useMyRoutes: () => ({ routes: [{ slug: 'r1', name: 'Southern Ridges' }], error: null, reload: vi.fn() }),
  forgetMyRoute: vi.fn(),
}));
const mapIntent = vi.hoisted(() => ({ openMapWith: vi.fn() }));
vi.mock('../lib/mapIntent', () => mapIntent);
vi.mock('../lib/savedDetails', () => ({
  nameFromSlug: (slug: string) => slug,
  useSavedDetails: () => ({
    ready: true,
    routeTitles: new Map([['osm-hiking-7297059', 'Sentiero verificato di test']]),
    routes: new Map([['southern-ridges', { slug: 'southern-ridges', name: 'Southern Ridges', distanceM: 10000, gainM: 300 }]]),
    places: new Map([['bukit-timah', { slug: 'bukit-timah', name: 'Bukit Timah Hill', type: 'hill', summitM: 164, gainM: null }]]),
  }),
}));

import { AccountMenu } from './AccountMenu';
import { AccountSaved } from './AccountSaved';
import { DeleteAccountDialog, isDeleteConfirmed } from './DeleteAccountDialog';
import { HeaderControls } from './HeaderControls';
import { SettingsPreferences } from './SettingsPreferences';
import { SettingsProfile } from './SettingsProfile';
import { UnitsProvider } from './UnitsContext';
import { formatDistanceIn, formatHeight, formatRadius, loadUnits } from '../lib/units';
import { resetSavedForTests, toggleSavedPlace, toggleSavedRoute } from '../lib/saved';

beforeEach(() => {
  localStorage.clear();
  resetSavedForTests();
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  USER.isAdmin = false;
});

describe('avatar menu keyboard behaviour', () => {
  it('opens onto the first item with Enter, moves with the arrows, and Escape returns to the avatar', () => {
    render(<AccountMenu />);
    const trigger = screen.getByRole('button', { name: 'Account: ridge_runner' });
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');

    trigger.focus();
    fireEvent.keyDown(trigger, { key: 'Enter' });
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const items = screen.getAllByRole('menuitem');
    expect(items[0]).toBe(document.activeElement);

    fireEvent.keyDown(items[0], { key: 'ArrowDown' });
    expect(items[1]).toBe(document.activeElement);
    fireEvent.keyDown(items[1], { key: 'ArrowUp' });
    expect(items[0]).toBe(document.activeElement);
    fireEvent.keyDown(items[0], { key: 'End' });
    expect(items[items.length - 1]).toBe(document.activeElement);

    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('labels the owner account admin only when the trusted Auth role is present', () => {
    USER.isAdmin = true;
    render(<AccountMenu />);
    const trigger = screen.getByRole('button', { name: 'Account: ridge_runner' });
    fireEvent.keyDown(trigger, { key: 'Enter' });
    expect(screen.getByText(/Amministratore · Il mio profilo/)).toBeTruthy();
  });

  it('lists the destinations and puts Log out last', () => {
    render(<AccountMenu />);
    const trigger = screen.getByRole('button', { name: 'Account: ridge_runner' });
    fireEvent.keyDown(trigger, { key: ' ' });
    const names = screen.getAllByRole('menuitem').map((item) => item.textContent ?? '');
    expect(names[0]).toContain('Il mio profilo');
    expect(names.at(-1)).toContain('Esci');
    expect(screen.getByRole('menuitem', { name: /Impostazioni/ }).getAttribute('href')).toBe('/#settings/profile');
    expect(screen.getByRole('menuitem', { name: /Salvati/ }).getAttribute('href')).toBe('/#account/saved');
  });
});

describe('unità metriche obbligatorie', () => {
  it('ignora la vecchia preferenza imperial e non mostra alcun convertitore', () => {
    localStorage.setItem('hillgpx.units', 'imperial');
    render(
      <UnitsProvider>
        <HeaderControls />
        <SettingsPreferences />
      </UnitsProvider>,
    );
    expect(loadUnits()).toBe('metric');
    expect(formatHeight(1250)).toBe('1250 m');
    expect(formatDistanceIn(12400)).toBe('12.4 km');
    expect(formatRadius(12000)).toBe('12 km');
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.queryByRole('button', { name: /feet|ft|piedi/i })).toBeNull();
  });
});

function ProfileHarness() {
  const [draft, setDraft] = useState<string | null>(null);
  return <SettingsProfile user={USER} draft={draft} onDraft={setDraft} />;
}

describe('validazione del nickname', () => {
  const field = () => screen.getByLabelText('Nickname') as HTMLInputElement;
  const save = () => screen.getByRole('button', { name: 'Salva nickname' }) as HTMLButtonElement;

  it('propone un nickname ironico senza salvare automaticamente', () => {
    render(<ProfileHarness />);
    fireEvent.click(screen.getByRole('button', { name: /Fatti ribattezzare dal Becco/ }));
    const suggested = field().value;
    expect(suggested).not.toBe(USER.username);
    expect(suggested.length).toBeLessThanOrEqual(24);
    expect(save().disabled).toBe(false);
    expect(auth.changeUsername).not.toHaveBeenCalled();
  });

  it('stays quiet while typing, shows the rule on blur, clears once valid', () => {
    render(<ProfileHarness />);
    expect(save().disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Annulla' }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(field(), { target: { value: 'ab' } });
    expect(screen.queryByText('Inserisci almeno 3 caratteri.')).toBeNull();
    expect(screen.getByText('Modifiche non salvate')).toBeTruthy();

    fireEvent.blur(field());
    expect(screen.getByText('Inserisci almeno 3 caratteri.')).toBeTruthy();
    expect(field().getAttribute('aria-invalid')).toBe('true');

    fireEvent.change(field(), { target: { value: 'abc' } });
    expect(screen.queryByText('Inserisci almeno 3 caratteri.')).toBeNull();
    expect(field().getAttribute('aria-invalid')).toBeNull();
  });

  it('words each rule', () => {
    render(<ProfileHarness />);
    fireEvent.change(field(), { target: { value: 'x'.repeat(25) } });
    fireEvent.blur(field());
    expect(screen.getByText('Non superare i 24 caratteri.')).toBeTruthy();
    fireEvent.change(field(), { target: { value: 'no spaces' } });
    expect(screen.getByText('Usa solo lettere senza accenti, numeri, punti, trattini o underscore.')).toBeTruthy();
  });

  it('shows the counter and the live preview', () => {
    render(<ProfileHarness />);
    fireEvent.change(field(), { target: { value: 'new_name' } });
    expect(screen.getByText('8/24')).toBeTruthy();
    expect(screen.getByText('Anteprima del nome:').textContent).toBe('Anteprima del nome: @new_name');
  });

  it('reports a taken name from the server', async () => {
    auth.changeUsername.mockRejectedValue(new ApiError('That username is taken.', 409));
    render(<ProfileHarness />);
    fireEvent.change(field(), { target: { value: 'taken_one' } });
    fireEvent.click(save());
    expect(await screen.findByText('@taken_one è già in uso. Scegline un altro.')).toBeTruthy();
  });

  it('confirms a successful rename inline and with a toast', async () => {
    auth.changeUsername.mockResolvedValue(undefined);
    render(<ProfileHarness />);
    fireEvent.change(field(), { target: { value: 'fresh_name' } });
    fireEvent.click(save());
    await waitFor(() => expect(auth.changeUsername).toHaveBeenCalledWith('fresh_name'));
    expect(await screen.findByText('Nickname aggiornato')).toBeTruthy();
    expect(screen.getByText('Nickname salvato: @fresh_name.')).toBeTruthy();
  });
});

describe('delete account confirmation', () => {
  const deleteButton = () => screen.getByRole('button', { name: 'Delete account' }) as HTMLButtonElement;
  const typeName = (value: string) => fireEvent.change(screen.getByLabelText(/to confirm/), { target: { value } });

  it('matches the username exactly', () => {
    expect(isDeleteConfirmed('ridge_runner', 'ridge_runner')).toBe(true);
    expect(isDeleteConfirmed('Ridge_Runner', 'ridge_runner')).toBe(false);
    expect(isDeleteConfirmed('ridge_runner ', 'ridge_runner')).toBe(false);
    expect(isDeleteConfirmed('', 'ridge_runner')).toBe(false);
  });

  it('keeps Delete disabled until the name matches, and Escape and Cancel close it', () => {
    const onClose = vi.fn();
    render(<DeleteAccountDialog user={USER} onClose={onClose} />);
    expect(screen.getByRole('dialog', { name: 'Delete your account?' })).toBeTruthy();
    expect(deleteButton().disabled).toBe(true);
    typeName('ridge');
    expect(deleteButton().disabled).toBe(true);
    typeName('ridge_runner');
    expect(deleteButton().disabled).toBe(false);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('shows Deleting… (and ignores Escape) while running, then confirms', async () => {
    let finish: () => void = () => undefined;
    auth.deleteAccount.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    const onClose = vi.fn();
    render(<DeleteAccountDialog user={USER} onClose={onClose} />);
    typeName('ridge_runner');
    fireEvent.click(deleteButton());
    expect(await screen.findByText('Deleting…')).toBeTruthy();
    expect(auth.deleteAccount).toHaveBeenCalledWith('', { stay: true });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();

    await act(async () => finish());
    expect(await screen.findByText('Account deleted')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Back to the map' })).toBeTruthy();
  });
});

describe('saved items open on the map', () => {
  it('opens a saved route with the route intent', () => {
    toggleSavedRoute('southern-ridges');
    render(
      <UnitsProvider>
        <AccountSaved tab="routes" />
      </UnitsProvider>,
    );
    expect(screen.getByText('Percorso · 10.0 km · +300 m')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Apri Southern Ridges sulla mappa' }));
    expect(mapIntent.openMapWith).toHaveBeenCalledWith({ kind: 'route', slug: 'southern-ridges' });
  });

  it('uses the canonical index title for a saved trail absent from the geometry dataset', () => {
    toggleSavedRoute('osm-hiking-7297059');
    toggleSavedRoute('osm-hiking-16229098');
    render(<UnitsProvider><AccountSaved tab="routes" /></UnitsProvider>);
    expect(screen.getByText('Sentiero verificato di test')).toBeTruthy();
    expect(screen.getByText('Sentiero (titolo non disponibile)')).toBeTruthy();
    expect(screen.queryByText('osm-hiking-16229098')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Apri Sentiero verificato di test sulla mappa' }));
    expect(mapIntent.openMapWith).toHaveBeenCalledWith({ kind: 'route', slug: 'osm-hiking-7297059' });
  });

  it('opens a saved place with the venue intent', () => {
    toggleSavedPlace('bukit-timah');
    render(
      <UnitsProvider>
        <AccountSaved tab="places" />
      </UnitsProvider>,
    );
    expect(screen.getByText('Luogo · 164 m')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Apri Bukit Timah Hill sulla mappa' }));
    expect(mapIntent.openMapWith).toHaveBeenCalledWith({ kind: 'venue', slug: 'bukit-timah' });
  });

  it('shows the empty state when nothing is saved', () => {
    render(
      <UnitsProvider>
        <AccountSaved tab="routes" />
      </UnitsProvider>,
    );
    expect(screen.getByText('Non hai ancora salvato nulla. Usa il cuore sulla scheda per ritrovarla qui.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Esplora la mappa' })).toBeTruthy();
  });
});
