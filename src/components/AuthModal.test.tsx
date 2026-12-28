import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AuthModal, SetPasswordModal } from './AuthModal';

const auth = vi.hoisted(() => ({
  logIn: vi.fn(async () => undefined),
  resetPasswordForEmail: vi.fn(async () => undefined),
  finishPasswordReset: vi.fn(async () => undefined),
}));
const access = vi.hoisted(() => ({ enabled: true, signup: true }));
vi.mock('../lib/communityAccess', () => ({
  get COMMUNITY_ACCOUNTS_READY() { return access.enabled; },
  get COMMUNITY_PUBLIC_SIGNUP_ENABLED() { return access.enabled && access.signup; },
}));

vi.mock('../lib/auth', () => ({
  GOOGLE_CLIENT_ID: '',
  isGoogleMail: () => false,
  ...auth,
  logInWithGoogle: vi.fn(),
  resendConfirmation: vi.fn(),
  signUp: vi.fn(),
}));
afterEach(() => { cleanup(); vi.clearAllMocks(); access.enabled = true; access.signup = true; });

describe('account email forms', () => {
  it('does not offer registration before dedicated backend and RLS are ready', () => {
    access.enabled = false;
    render(<AuthModal onClose={() => undefined} />);
    expect(screen.getByRole('dialog', { name: 'Account in preparazione' })).toBeTruthy();
    expect(screen.queryByLabelText('Email')).toBeNull();
  });

  it('offers login and recovery, not signup, during the invited-users beta', () => {
    access.signup = false;
    render(<AuthModal onClose={() => undefined} />);
    expect(screen.getByRole('dialog', { name: 'Accedi a Cima Becco' })).toBeTruthy();
    expect(screen.queryByRole('tab', { name: 'Registrati' })).toBeNull();
    expect(screen.queryByLabelText('Username')).toBeNull();
    expect(screen.getByRole('button', { name: 'Accedi' })).toBeTruthy();
    expect(screen.getByText(/Area personale in beta/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Password dimenticata?' })).toBeTruthy();
  });

  it('keeps public sign-up usernames separate from account emails', () => {
    render(<AuthModal onClose={() => undefined} />);
    const username = screen.getByLabelText('Nome da battaglia') as HTMLInputElement;
    expect(username.type).toBe('text');
    expect(username.autocomplete).toBe('username');
    expect(username.value).toMatch(/^[a-z0-9-]{3,24}$/);
    const before = username.value;
    fireEvent.click(screen.getByRole('button', { name: /Fatti dare un altro nome dal Becco/ }));
    expect((screen.getByLabelText('Nome da battaglia') as HTMLInputElement).value).not.toBe(before);
  });

  it('signs in with email and never submits a public username', async () => {
    const onClose = vi.fn();
    render(<AuthModal onClose={onClose} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Accedi' }));
    const email = screen.getByLabelText('Indirizzo email') as HTMLInputElement;
    const submit = screen.getByRole('button', { name: 'Accedi' }) as HTMLButtonElement;
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password123' } });
    fireEvent.change(email, { target: { value: 'RidgeRunner' } });
    expect(submit.disabled).toBe(true);
    expect(auth.logIn).not.toHaveBeenCalled();
    fireEvent.change(email, { target: { value: 'ridge@example.com' } });
    fireEvent.click(submit);
    await waitFor(() => expect(auth.logIn).toHaveBeenCalledWith('ridge@example.com', 'password123'));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('sends password reset to the supplied email without accepting a username', async () => {
    render(<AuthModal onClose={() => undefined} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Accedi' }));
    fireEvent.click(screen.getByRole('button', { name: 'Password dimenticata?' }));
    const email = screen.getByLabelText('Indirizzo email');
    const submit = screen.getByRole('button', { name: 'Invia link di recupero' }) as HTMLButtonElement;
    fireEvent.change(email, { target: { value: 'RidgeRunner' } });
    expect(submit.disabled).toBe(true);
    fireEvent.change(email, { target: { value: 'ridge@example.com' } });
    fireEvent.click(submit);
    await waitFor(() => expect(auth.resetPasswordForEmail).toHaveBeenCalledWith('ridge@example.com'));
  });
  it('shows the invitation password form and saves it through the signed-in session', async () => {
    const onClose = vi.fn();
    render(<SetPasswordModal onClose={onClose} />);
    expect(screen.getByRole('dialog', { name: 'Imposta la password' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Nuova password'), { target: { value: 'a-safe-password-123' } });
    fireEvent.change(screen.getByLabelText('Conferma password'), { target: { value: 'a-safe-password-123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salva la password' }));
    await waitFor(() => expect(auth.finishPasswordReset).toHaveBeenCalledWith('a-safe-password-123'));
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  });

});
