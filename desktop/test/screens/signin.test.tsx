import React from 'react';
import { answerConfirm } from '../helpers/dialogs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import SignIn from '../../src/screens/SignIn';
import { clearSession, getCurrentUser } from '../../src/api/auth';
import { requireAccount, takePendingAction } from '../../src/api/accountGate';
import { renderWithProviders } from '../helpers/render';
import { API, apiError, http, HttpResponse, useMockServer, server } from '../helpers/server';
import { testUser } from '../helpers/fixtures';

const toast = vi.hoisted(() => vi.fn());
vi.mock('../../src/store/toasts', () => ({ showToast: toast, dismissToast: () => {}, useToasts: () => [] }));

useMockServer();
afterEach(() => {
  clearSession();
  toast.mockClear();
});

const tokens = { accessToken: 'acc', refreshToken: 'ref', user: testUser };
const email = () => screen.getByRole('textbox', { name: 'Email' });
const password = () => screen.getByLabelText('Password');

const open = (state?: { reason?: string; mode?: 'signin' | 'signup' }) => {
  return renderWithProviders(<SignIn />, { route: { pathname: '/signin', state } });
};

describe('sign in screen', () => {
  it('WEB-SIGNIN-001 signs in with trimmed email, welcomes the user and goes home', async () => {
    let sent: unknown;
    server.use(
      http.post(`${API}/auth/login`, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json(tokens);
      }),
    );
    const { user, location } = open();
    expect(screen.getByText('Your playlists, favourites and history sync to your Sonare account.')).toBeInTheDocument();
    await user.type(email(), '  listener@sonare.test ');
    await user.type(password(), 'hunter22');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(location()).toBe('/home'));
    expect(sent).toEqual({ email: 'listener@sonare.test', password: 'hunter22' });
    expect(getCurrentUser()).toEqual(testUser);
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Welcome, Test Listener' }));
  });

  it('WEB-SIGNIN-002 shows the server error and stays on the form', async () => {
    server.use(http.post(`${API}/auth/login`, () => apiError(401, 'INVALID_CREDENTIALS', 'Wrong email or password')));
    const { user, location } = open();
    await user.type(email(), 'a@b.co');
    await user.type(password(), 'nope');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Wrong email or password');
    expect(location()).toBe('/signin');
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled();
  });

  it('WEB-SIGNIN-003 cannot submit until both email and password are filled', async () => {
    const { user } = open();
    const submit = screen.getByRole('button', { name: 'Sign in' });
    expect(submit).toBeDisabled();
    await user.type(email(), 'a@b.co');
    expect(submit).toBeDisabled();
    await user.type(password(), 'x');
    expect(submit).toBeEnabled();
  });

  it('WEB-SIGNIN-004 shows "Please wait…" while the request is out', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    server.use(
      http.post(`${API}/auth/login`, async () => {
        await gate;
        return HttpResponse.json(tokens);
      }),
    );
    const { user } = open();
    await user.type(email(), 'a@b.co');
    await user.type(password(), 'x');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByRole('button', { name: 'Please wait…' })).toBeDisabled();
    release();
    await waitFor(() => expect(getCurrentUser()).not.toBeNull());
  });
});

describe('create account', () => {
  it('WEB-SIGNIN-005 switching modes adds the display name field and clears the error', async () => {
    server.use(http.post(`${API}/auth/login`, () => apiError(401, 'X', 'Nope')));
    const { user } = open();
    await user.type(email(), 'a@b.co');
    await user.type(password(), 'x');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    await screen.findByRole('alert');
    await user.click(screen.getByRole('button', { name: 'New to Sonare? Create an account' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Display name' })).toBeInTheDocument();
    expect(password()).toHaveAttribute('minlength', '8');
    expect(password()).toHaveAttribute('autocomplete', 'new-password');
    await user.click(screen.getByRole('button', { name: 'Already have an account? Sign in' }));
    expect(screen.queryByRole('textbox', { name: 'Display name' })).not.toBeInTheDocument();
  });

  it('WEB-SIGNIN-006 registers with the given name, or the email name when left blank', async () => {
    const bodies: any[] = [];
    server.use(
      http.post(`${API}/auth/register`, async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json(tokens, { status: 201 });
      }),
    );
    const { user, location } = open({ mode: 'signup' });
    expect(screen.getByRole('heading', { level: 1, name: 'Create account' })).toBeInTheDocument();
    await user.type(email(), 'nova@sonare.test');
    await user.type(password(), 'longpass1');
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    await waitFor(() => expect(location()).toBe('/home'));
    expect(bodies[0]).toEqual({ email: 'nova@sonare.test', password: 'longpass1', displayName: 'nova' });
  });
});

describe('verifying a new account', () => {
  it('WEB-SIGNIN-011 after signing up, the emailed code can be entered before going on, or skipped', async () => {
    const unverified = { ...tokens, user: { ...testUser, emailVerified: false } };
    let typed: unknown;
    server.use(
      http.post(`${API}/auth/register`, () => HttpResponse.json(unverified, { status: 201 })),
      http.post(`${API}/auth/verify-email-code`, async ({ request }) => {
        typed = ((await request.json()) as { code: string }).code;
        return HttpResponse.json({ ok: true });
      }),
    );
    const { user, location } = open({ mode: 'signup' });
    await user.type(email(), 'nova@sonare.test');
    await user.type(password(), 'longpass1');
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('Verify your email')).toBeInTheDocument();
    expect(location()).toBe('/signin');
    await user.type(screen.getByRole('textbox', { name: 'Verification code' }), '123456');
    await user.click(screen.getByRole('button', { name: 'Verify' }));
    await waitFor(() => expect(location()).toBe('/home'));
    expect(typed).toBe('123456');
    expect(getCurrentUser()?.emailVerified).toBe(true);
  });

  it('WEB-SIGNIN-013 each field has a label above it that stays while typing', async () => {
    const { user } = open({ mode: 'signup' });
    for (const name of ['Display name', 'Email', 'Password']) {
      expect(screen.getByText(name, { selector: 'label' })).toBeInTheDocument();
    }
    await user.type(email(), 'nova@sonare.test');
    expect(screen.getByText('Email', { selector: 'label' })).toBeVisible();
    expect(screen.getByLabelText('Display name')).toHaveAttribute('id', 'signin-name');
  });

  it('WEB-SIGNIN-012 "Skip for now" goes on unverified', async () => {
    server.use(
      http.post(`${API}/auth/register`, () =>
        HttpResponse.json({ ...tokens, user: { ...testUser, emailVerified: false } }, { status: 201 }),
      ),
    );
    const { user, location } = open({ mode: 'signup' });
    await user.type(email(), 'nova@sonare.test');
    await user.type(password(), 'longpass1');
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    await user.click(await screen.findByRole('button', { name: 'Skip for now' }));
    await waitFor(() => expect(location()).toBe('/home'));
    expect(getCurrentUser()?.emailVerified).toBe(false);
  });
});

describe('arriving from the account gate', () => {
  it("WEB-SIGNIN-007 shows why the account is needed and finishes the guest's action after signing up", async () => {
    server.use(http.post(`${API}/auth/register`, () => HttpResponse.json(tokens, { status: 201 })));
    const liked = vi.fn();
    requireAccount('Create a free account to save songs you love.', liked);
    const { user } = open({ reason: 'Create a free account to save songs you love.', mode: 'signup' });
    // The gate asked first, in place; "Create account" brings the guest here with the reason.
    expect(await answerConfirm(user, true)).toBe('Create a free account');
    expect(screen.getByText('Create a free account to save songs you love.')).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: 'Display name' }), 'Nova');
    await user.type(email(), 'nova@sonare.test');
    await user.type(password(), 'longpass1');
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    await waitFor(() => expect(liked).toHaveBeenCalledTimes(1));
  });

  it("WEB-SIGNIN-008 leaving without signing in forgets the guest's action", () => {
    const liked = vi.fn();
    requireAccount('why', liked);
    const { unmount } = open({ reason: 'why', mode: 'signup' });
    unmount();
    expect(takePendingAction()).toBeNull();
    expect(liked).not.toHaveBeenCalled();
  });
});

describe('forgot password', () => {
  it('WEB-SIGNIN-009 "Forgot password?" emails a code, checks it, sets the new password and fills in sign-in', async () => {
    const sent: Record<string, unknown> = {};
    server.use(
      http.post(`${API}/auth/forgot-password`, async ({ request }) => {
        sent.forgot = await request.json();
        return HttpResponse.json({ ok: true });
      }),
      http.post(`${API}/auth/verify-reset-code`, async ({ request }) => {
        sent.verify = await request.json();
        return HttpResponse.json({ resetToken: 'reset-1' });
      }),
      http.post(`${API}/auth/reset-password`, async ({ request }) => {
        sent.reset = await request.json();
        return HttpResponse.json({ ok: true });
      }),
    );
    const { user } = open();
    await user.click(screen.getByRole('button', { name: 'Forgot password?' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Reset password' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Password')).not.toBeInTheDocument();
    await user.type(email(), ' Listener@Sonare.test ');
    await user.click(screen.getByRole('button', { name: 'Send code' }));
    expect(await screen.findByRole('status')).toHaveTextContent('If an account exists for listener@sonare.test');
    expect(sent.forgot).toEqual({ email: 'listener@sonare.test' });

    await user.type(screen.getByLabelText('Reset code'), '123 456');
    await user.click(screen.getByRole('button', { name: 'Check code' }));
    expect(await screen.findByLabelText('New password')).toBeInTheDocument();
    expect(sent.verify).toEqual({ email: 'listener@sonare.test', code: '123456' });

    await user.type(screen.getByLabelText('New password'), 'brandnew1');
    await user.type(screen.getByLabelText('Repeat new password'), 'brandnew2');
    await user.click(screen.getByRole('button', { name: 'Set new password' }));
    expect(screen.getByRole('alert')).toHaveTextContent("The passwords don't match");
    await user.clear(screen.getByLabelText('Repeat new password'));
    await user.type(screen.getByLabelText('Repeat new password'), 'brandnew1');
    await user.click(screen.getByRole('button', { name: 'Set new password' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Password changed. Sign in with your new password.');
    expect(sent.reset).toEqual({ token: 'reset-1', password: 'brandnew1' });
    expect(email()).toHaveValue('listener@sonare.test');
    expect(password()).toBeInTheDocument();
    expect(getCurrentUser()).toBeNull();
  });

  it('WEB-SIGNIN-010 a wrong code or a rate limit shows why, and "Back to sign in" returns to the form', async () => {
    server.use(
      http.post(`${API}/auth/forgot-password`, () => HttpResponse.json({ ok: true })),
      http.post(`${API}/auth/verify-reset-code`, () =>
        apiError(400, 'INVALID_CODE', "That code isn't right. Check the email and try again."),
      ),
    );
    const { user } = open();
    await user.click(screen.getByRole('button', { name: 'Forgot password?' }));
    await user.type(email(), 'a@b.co');
    await user.click(screen.getByRole('button', { name: 'Send code' }));
    await user.type(await screen.findByLabelText('Reset code'), '000000');
    await user.click(screen.getByRole('button', { name: 'Check code' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("That code isn't right");

    server.use(http.post(`${API}/auth/forgot-password`, () => apiError(429, 'RATE_LIMITED', 'Too many attempts')));
    await user.click(screen.getByRole('button', { name: 'Send a new code' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many attempts');
    await user.click(screen.getByRole('button', { name: 'Back to sign in' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(password()).toBeInTheDocument();
  });
});
