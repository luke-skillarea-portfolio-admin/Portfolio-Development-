import { test, expect } from '@playwright/test';
import { API, uniqueUser } from './_helpers';

/**
 * These tests exercise the backend /auth/google/ endpoint via its DEBUG-only
 * bypass — passing `debug_email` skips Google's public-key JWT verification so
 * we don't need to mint real ID tokens in tests. Real production traffic must
 * send a `credential` field with a Google-issued token.
 */

test.describe('Google sign-in endpoint', () => {
  test('first call creates a user account (created: true)', async ({ request }) => {
    const u = uniqueUser('gg');
    const res = await request.post(`${API}/auth/google/`, {
      data: { debug_email: u.email, debug_name: 'GG User' },
    });
    expect(res.status(), await res.text()).toBe(200);
    const body = await res.json();
    expect(body.created).toBe(true);
    expect(body.user.account_type).toBe('user');
    expect(body.user.email.toLowerCase()).toBe(u.email.toLowerCase());
  });

  test('second call for same email logs into the existing account (created: false)', async ({ request }) => {
    const u = uniqueUser('gg2');
    const first = await request.post(`${API}/auth/google/`, {
      data: { debug_email: u.email, debug_name: 'First' },
    });
    const firstId = (await first.json()).user.id;

    const second = await request.post(`${API}/auth/google/`, {
      data: { debug_email: u.email, debug_name: 'Second' },
    });
    expect(second.status()).toBe(200);
    const body = await second.json();
    expect(body.created).toBe(false);
    expect(body.user.id).toBe(firstId);
  });

  test('missing credential in a non-DEBUG payload is 400', async ({ request }) => {
    // Sending a real body without either debug_email or credential.
    const res = await request.post(`${API}/auth/google/`, { data: {} });
    // In DEBUG we still take the credential path; empty credential → 400.
    expect(res.status()).toBe(400);
  });

  test('username collisions are handled — second Google user with a taken local-part gets a suffix', async ({ request }) => {
    // Seed one account whose username matches the local-part we're about to use.
    const local = `collide${Date.now()}`;
    // First signup grabs `collideXXX`.
    const first = await request.post(`${API}/auth/google/`, {
      data: { debug_email: `${local}@example.com`, debug_name: 'A' },
    });
    expect((await first.json()).user.username).toBe(local);

    // Different Google email but SAME local part on a different domain →
    // username collision. New user should be `collideXXX1`.
    const second = await request.post(`${API}/auth/google/`, {
      data: { debug_email: `${local}@other.com`, debug_name: 'B' },
    });
    expect(second.status()).toBe(200);
    const bodyTwo = await second.json();
    expect(bodyTwo.created).toBe(true);
    expect(bodyTwo.user.username).toBe(`${local}1`);
  });

  test('Google account with existing verified email logs in and keeps the account', async ({ request, playwright }) => {
    // Seed a regular signup (email+password), verify it.
    const u = uniqueUser('ex');
    const seedCtx = await playwright.request.newContext();
    const s = await seedCtx.post(`${API}/auth/register/user/`, {
      data: {
        username: u.username, email: u.email,
        password: u.password, password_confirm: u.password,
      },
      timeout: 60_000,
    });
    expect(s.status()).toBe(201);
    const otp = (await (await seedCtx.get(`${API}/auth/_debug/otp/${encodeURIComponent(u.email)}/`)).json()).email_verification_code;
    await seedCtx.post(`${API}/auth/verify-email/`, { data: { email: u.email, code: otp } });
    const meRes = await seedCtx.get(`${API}/auth/me/`);
    const localUserId = (await meRes.json()).user.id;
    await seedCtx.dispose();

    // Now "sign in with Google" using the same email — should map onto that account.
    const gRes = await request.post(`${API}/auth/google/`, {
      data: { debug_email: u.email, debug_name: 'Whatever' },
    });
    expect(gRes.status()).toBe(200);
    const gBody = await gRes.json();
    expect(gBody.created).toBe(false);
    expect(gBody.user.id).toBe(localUserId);
    // Username unchanged; account_type unchanged.
    expect(gBody.user.username).toBe(u.username);
    expect(gBody.user.account_type).toBe('user');
  });
});
