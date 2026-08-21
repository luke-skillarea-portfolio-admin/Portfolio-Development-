import { test, expect } from '@playwright/test';
import { API, uniqueUser, apiSignup, apiFetchOtp, apiVerify } from './_helpers';

/** Sign up + verify + log in (session on the passed request context). */
async function seedLoggedIn(request, prefix = 'msg') {
  const u = uniqueUser(prefix);
  await apiSignup(request, u);
  const { email_verification_code } = await apiFetchOtp(request, u.email);
  const v = await apiVerify(request, u.email, email_verification_code);
  expect(v.status).toBe(200);
  // apiVerify's server side logs the user in for THAT request context.
  const login = await request.post(`${API}/auth/login/`, {
    data: { username_or_email: u.email, password: u.password },
  });
  expect(login.status()).toBe(200);
  const me = await request.get(`${API}/auth/me/`);
  return { ...u, id: (await me.json()).user.id };
}

test.describe('Directory API is admin-only', () => {
  test('regular user gets 403 from /users/', async ({ request }) => {
    await seedLoggedIn(request);
    const res = await request.get(`${API}/auth/users/`);
    expect(res.status()).toBe(403);
  });

  test('unauthenticated gets 403 from /users/', async ({ playwright }) => {
    const anon = await playwright.request.newContext();
    const res = await anon.get(`${API}/auth/users/`);
    expect(res.status()).toBe(403);
    await anon.dispose();
  });
});

test.describe('Chat perf: delta-fetch, batch mark-read, unread summary', () => {
  test('delta-fetch returns only messages newer than `since`', async ({ request, playwright }) => {
    const alice = await seedLoggedIn(request, 'alice');
    const bobCtx = await playwright.request.newContext();
    const bob = uniqueUser('bob');
    await bobCtx.post(`${API}/auth/register/user/`, {
      data: { username: bob.username, email: bob.email, password: bob.password, password_confirm: bob.password },
      timeout: 60_000,
    });
    const bobOtp = await bobCtx.get(`${API}/auth/_debug/otp/${encodeURIComponent(bob.email)}/`);
    await bobCtx.post(`${API}/auth/verify-email/`, {
      data: { email: bob.email, code: (await bobOtp.json()).email_verification_code },
    });
    await bobCtx.post(`${API}/auth/login/`, {
      data: { username_or_email: bob.email, password: bob.password },
    });
    const bobMe = await bobCtx.get(`${API}/auth/me/`);
    const bobId = (await bobMe.json()).user.id;

    // Alice creates conversation with Bob and sends 3 messages.
    const conv = await request.post(`${API}/auth/messages/conversations/create/`, {
      data: { participant_id: bobId },
    });
    const convId = (await conv.json()).conversation.id;

    for (const text of ['first', 'second', 'third']) {
      const r = await request.post(`${API}/auth/messages/conversations/${convId}/send/`, {
        data: { content: text },
      });
      expect(r.status()).toBe(201);
    }

    // Full fetch: 3 messages.
    const fullRes = await request.get(`${API}/auth/messages/conversations/${convId}/messages/`);
    const full = (await fullRes.json()).messages;
    expect(full.length).toBe(3);
    const secondId = full[1].id;

    // Delta with since=<second's id>: only the third.
    const deltaRes = await request.get(
      `${API}/auth/messages/conversations/${convId}/messages/?since=${secondId}`
    );
    const delta = (await deltaRes.json()).messages;
    expect(delta.length).toBe(1);
    expect(delta[0].content).toBe('third');

    // since= a huge id → empty.
    const emptyRes = await request.get(
      `${API}/auth/messages/conversations/${convId}/messages/?since=999999`
    );
    expect((await emptyRes.json()).messages).toEqual([]);

    await bobCtx.dispose();
  });

  test('batch mark-read updates all unread from the other participant in one call', async ({ request, playwright }) => {
    const alice = await seedLoggedIn(request, 'alice');
    const bobCtx = await playwright.request.newContext();
    const bob = uniqueUser('bob');
    await bobCtx.post(`${API}/auth/register/user/`, {
      data: { username: bob.username, email: bob.email, password: bob.password, password_confirm: bob.password },
      timeout: 60_000,
    });
    const bobOtp = (await (await bobCtx.get(`${API}/auth/_debug/otp/${encodeURIComponent(bob.email)}/`)).json()).email_verification_code;
    await bobCtx.post(`${API}/auth/verify-email/`, { data: { email: bob.email, code: bobOtp } });
    await bobCtx.post(`${API}/auth/login/`, { data: { username_or_email: bob.email, password: bob.password } });
    const bobId = (await (await bobCtx.get(`${API}/auth/me/`)).json()).user.id;

    // Alice → Bob: send 2 messages.
    const conv = await request.post(`${API}/auth/messages/conversations/create/`, {
      data: { participant_id: bobId },
    });
    const convId = (await conv.json()).conversation.id;
    await request.post(`${API}/auth/messages/conversations/${convId}/send/`, { data: { content: 'hi' } });
    await request.post(`${API}/auth/messages/conversations/${convId}/send/`, { data: { content: 'again' } });

    // Bob's unread-summary shows 1 unread conversation.
    const before = await bobCtx.get(`${API}/auth/messages/unread-summary/`);
    expect((await before.json()).unread_conversations).toBe(1);

    // Bob batch-marks read.
    const mark = await bobCtx.post(`${API}/auth/messages/conversations/${convId}/mark-read/`, {});
    expect(mark.status()).toBe(200);
    expect((await mark.json()).marked_read).toBe(2);

    // Summary drops back to 0.
    const after = await bobCtx.get(`${API}/auth/messages/unread-summary/`);
    expect((await after.json()).unread_conversations).toBe(0);

    // Alice's summary is 0 all along (she sent, she didn't receive).
    const aliceSum = await request.get(`${API}/auth/messages/unread-summary/`);
    expect((await aliceSum.json()).unread_conversations).toBe(0);

    await bobCtx.dispose();
  });

  test('mark-read on non-participant conversation is 404', async ({ request, playwright }) => {
    await seedLoggedIn(request, 'strn');
    // Two other users chat privately.
    const aCtx = await playwright.request.newContext();
    const bCtx = await playwright.request.newContext();
    const a = uniqueUser('a');
    const b = uniqueUser('b');
    for (const [ctx, u] of [[aCtx, a], [bCtx, b]]) {
      await ctx.post(`${API}/auth/register/user/`, {
        data: { username: u.username, email: u.email, password: u.password, password_confirm: u.password },
        timeout: 60_000,
      });
      const otp = (await (await ctx.get(`${API}/auth/_debug/otp/${encodeURIComponent(u.email)}/`)).json()).email_verification_code;
      await ctx.post(`${API}/auth/verify-email/`, { data: { email: u.email, code: otp } });
      await ctx.post(`${API}/auth/login/`, { data: { username_or_email: u.email, password: u.password } });
    }
    const bId = (await (await bCtx.get(`${API}/auth/me/`)).json()).user.id;
    const conv = await aCtx.post(`${API}/auth/messages/conversations/create/`, { data: { participant_id: bId } });
    const convId = (await conv.json()).conversation.id;

    // Stranger (from `request`) tries to mark it read.
    const res = await request.post(`${API}/auth/messages/conversations/${convId}/mark-read/`, {});
    expect(res.status()).toBe(404);

    await aCtx.dispose();
    await bCtx.dispose();
  });
});
