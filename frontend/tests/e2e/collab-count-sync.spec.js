import { test, expect } from '@playwright/test';
import { API, uniqueUser, apiSignup, apiFetchOtp, apiVerify } from './_helpers';

async function seedLoggedInUser(request, prefix = 'cc') {
  const u = uniqueUser(prefix);
  await apiSignup(request, u);
  const otp = (await apiFetchOtp(request, u.email)).email_verification_code;
  await apiVerify(request, u.email, otp);
  await request.post(`${API}/auth/login/`, {
    data: { username_or_email: u.email, password: u.password },
  });
  const me = await request.get(`${API}/auth/me/`);
  return { ...u, id: (await me.json()).user.id };
}

async function collabCountFor(request, username) {
  const res = await request.get(`${API}/auth/profile/${username}/`);
  return (await res.json()).profile.collaboration_count;
}

test.describe('Collaboration count — live source of truth', () => {
  test('fresh user with no DMs has count 0', async ({ request }) => {
    const u = await seedLoggedInUser(request, 'fresh');
    expect(await collabCountFor(request, u.username)).toBe(0);
  });

  test('one-way message does NOT count for either party', async ({ request, playwright }) => {
    const alice = await seedLoggedInUser(request, 'alice');
    const bobCtx = await playwright.request.newContext();
    const bob = uniqueUser('bob');
    await bobCtx.post(`${API}/auth/register/user/`, {
      data: { username: bob.username, email: bob.email, password: bob.password, password_confirm: bob.password },
      timeout: 60_000,
    });
    const otp = (await (await bobCtx.get(`${API}/auth/_debug/otp/${encodeURIComponent(bob.email)}/`)).json()).email_verification_code;
    await bobCtx.post(`${API}/auth/verify-email/`, { data: { email: bob.email, code: otp } });
    await bobCtx.post(`${API}/auth/login/`, { data: { username_or_email: bob.email, password: bob.password } });
    const bobId = (await (await bobCtx.get(`${API}/auth/me/`)).json()).user.id;

    const conv = await request.post(`${API}/auth/messages/conversations/create/`, { data: { participant_id: bobId } });
    const convId = (await conv.json()).conversation.id;
    // Only Alice sends — Bob never replies.
    await request.post(`${API}/auth/messages/conversations/${convId}/send/`, { data: { content: 'hi' } });

    expect(await collabCountFor(request, alice.username)).toBe(0);
    expect(await collabCountFor(request, bob.username)).toBe(0);
    await bobCtx.dispose();
  });

  test('after both parties send, count is 1 for BOTH sides', async ({ request, playwright }) => {
    const alice = await seedLoggedInUser(request, 'alice2');
    const bobCtx = await playwright.request.newContext();
    const bob = uniqueUser('bob2');
    await bobCtx.post(`${API}/auth/register/user/`, {
      data: { username: bob.username, email: bob.email, password: bob.password, password_confirm: bob.password },
      timeout: 60_000,
    });
    const otp = (await (await bobCtx.get(`${API}/auth/_debug/otp/${encodeURIComponent(bob.email)}/`)).json()).email_verification_code;
    await bobCtx.post(`${API}/auth/verify-email/`, { data: { email: bob.email, code: otp } });
    await bobCtx.post(`${API}/auth/login/`, { data: { username_or_email: bob.email, password: bob.password } });
    const bobId = (await (await bobCtx.get(`${API}/auth/me/`)).json()).user.id;

    const conv = await request.post(`${API}/auth/messages/conversations/create/`, { data: { participant_id: bobId } });
    const convId = (await conv.json()).conversation.id;
    // Both parties send a message → qualifying conversation.
    await request.post(`${API}/auth/messages/conversations/${convId}/send/`, { data: { content: 'hi' } });
    await bobCtx.post(`${API}/auth/messages/conversations/${convId}/send/`, { data: { content: 'hey back' } });

    expect(await collabCountFor(request, alice.username)).toBe(1);
    expect(await collabCountFor(request, bob.username)).toBe(1);

    // Additional messages don't inflate the count.
    for (let i = 0; i < 5; i++) {
      await request.post(`${API}/auth/messages/conversations/${convId}/send/`, { data: { content: `x${i}` } });
    }
    expect(await collabCountFor(request, alice.username)).toBe(1);

    await bobCtx.dispose();
  });

  test('dashboard (/me/) and public profile agree on the count', async ({ request, playwright }) => {
    const alice = await seedLoggedInUser(request, 'ali3');
    const bobCtx = await playwright.request.newContext();
    const bob = uniqueUser('bob3');
    await bobCtx.post(`${API}/auth/register/user/`, {
      data: { username: bob.username, email: bob.email, password: bob.password, password_confirm: bob.password },
      timeout: 60_000,
    });
    const otp = (await (await bobCtx.get(`${API}/auth/_debug/otp/${encodeURIComponent(bob.email)}/`)).json()).email_verification_code;
    await bobCtx.post(`${API}/auth/verify-email/`, { data: { email: bob.email, code: otp } });
    await bobCtx.post(`${API}/auth/login/`, { data: { username_or_email: bob.email, password: bob.password } });
    const bobId = (await (await bobCtx.get(`${API}/auth/me/`)).json()).user.id;

    const conv = await request.post(`${API}/auth/messages/conversations/create/`, { data: { participant_id: bobId } });
    const convId = (await conv.json()).conversation.id;
    await request.post(`${API}/auth/messages/conversations/${convId}/send/`, { data: { content: 'hi' } });
    await bobCtx.post(`${API}/auth/messages/conversations/${convId}/send/`, { data: { content: 'yo' } });

    const meCount = (await (await request.get(`${API}/auth/me/`)).json()).user.collaboration_count;
    const publicCount = await collabCountFor(request, alice.username);
    expect(meCount).toBe(1);
    expect(publicCount).toBe(1);
    expect(meCount).toBe(publicCount);

    await bobCtx.dispose();
  });
});
