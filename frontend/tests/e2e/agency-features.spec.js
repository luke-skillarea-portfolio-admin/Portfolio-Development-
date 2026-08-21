import { test, expect } from '@playwright/test';
import { API, uniqueUser, apiSignup, apiFetchOtp, apiVerify, openAuthScreen } from './_helpers';

async function seedVerifiedLoggedIn(request) {
  const u = uniqueUser('ag');
  await apiSignup(request, u);
  const { email_verification_code } = await apiFetchOtp(request, u.email);
  const v = await apiVerify(request, u.email, email_verification_code);
  expect(v.status).toBe(200);
  const login = await request.post(`${API}/auth/login/`, {
    data: { username_or_email: u.email, password: u.password },
  });
  expect(login.status()).toBe(200);
  return u;
}

test.describe('Delete account: backend', () => {
  test('rejects wrong password, deletes with right one', async ({ request }) => {
    const u = await seedVerifiedLoggedIn(request);

    const wrong = await request.post(`${API}/auth/me/delete-account/`, {
      data: { username: u.username, password: 'nope-wrong' },
    });
    expect(wrong.status()).toBe(400);
    expect((await wrong.json()).error).toMatch(/password/i);

    const wrongUser = await request.post(`${API}/auth/me/delete-account/`, {
      data: { username: 'someone-else', password: u.password },
    });
    expect(wrongUser.status()).toBe(400);
    expect((await wrongUser.json()).error).toMatch(/username/i);

    const ok = await request.post(`${API}/auth/me/delete-account/`, {
      data: { username: u.username, password: u.password },
    });
    expect(ok.status()).toBe(200);

    // Session cleared; a follow-up authenticated call is now unauthorized.
    const me = await request.get(`${API}/auth/me/`);
    expect(me.status()).toBe(403);

    // Login with the same creds is rejected because the account is gone.
    const relogin = await request.post(`${API}/auth/login/`, {
      data: { username_or_email: u.username, password: u.password },
    });
    expect(relogin.status()).toBe(400);
  });

  test('agency delete detaches talents to standalone talent accounts', async ({ request, playwright }) => {
    // Seed an agency: signup → verify → upgrade to agency (tier1).
    const agency = await seedVerifiedLoggedIn(request);
    const upgrade = await request.post(`${API}/auth/account/upgrade/`, {
      data: { account_type: 'agency', agency_tier: 'tier1' },
    });
    expect(upgrade.status(), await upgrade.text()).toBe(200);

    // Get the agency's invite code so a talent can join.
    const inviteRes = await request.post(`${API}/auth/agency/invite-link/`, {});
    expect(inviteRes.status()).toBe(200);
    const inviteCode = (await inviteRes.json()).invite_code;
    expect(inviteCode).toBeTruthy();

    // Seed a talent that joins the agency via the invite (fresh request context so
    // the talent has their own session).
    const talentCtx = await playwright.request.newContext();
    const talent = uniqueUser('agt');
    const s = await talentCtx.post(`${API}/auth/register/agency-talent/`, {
      data: {
        username: talent.username,
        email: talent.email,
        password: talent.password,
        password_confirm: talent.password,
        invite_code: inviteCode,
      },
    });
    expect(s.status(), await s.text()).toBe(201);

    // Confirm the talent is linked to the agency and typed as agency_talent.
    const talentBefore = await request.get(`${API}/auth/profile/${talent.username}/`);
    expect(talentBefore.status()).toBe(200);
    const beforeProfile = (await talentBefore.json()).profile;
    expect(beforeProfile.account_type).toBe('agency_talent');
    expect(beforeProfile.agency?.username).toBe(agency.username);

    // Agency deletes their account. Talent should survive as standalone `talent`.
    const del = await request.post(`${API}/auth/me/delete-account/`, {
      data: { username: agency.username, password: agency.password },
    });
    expect(del.status(), await del.text()).toBe(200);
    expect((await del.json()).detached_talents).toBe(1);

    const talentAfter = await request.get(`${API}/auth/profile/${talent.username}/`);
    expect(talentAfter.status()).toBe(200);
    const afterProfile = (await talentAfter.json()).profile;
    expect(afterProfile.account_type).toBe('talent');
    expect(afterProfile.agency).toBeFalsy();

    await talentCtx.dispose();
  });

  test('unauthenticated delete request is 403', async ({ playwright }) => {
    const anon = await playwright.request.newContext();
    const res = await anon.post(`${API}/auth/me/delete-account/`, {
      data: { username: 'anyone', password: 'anything' },
    });
    expect(res.status()).toBe(403);
    await anon.dispose();
  });
});

test.describe('Delete account: Settings UI', () => {
  test('happy path — form gates confirm; success clears session', async ({ page, request }) => {
    const u = await seedVerifiedLoggedIn(request);

    // Log in via UI so the browser holds the session cookie.
    await openAuthScreen(page);
    await page.getByLabel('Username or Email').fill(u.email);
    await page.getByLabel('Password', { exact: true }).fill(u.password);
    await page.getByRole('button', { name: 'Login' }).click();
    await expect(page.getByRole('heading', { name: 'Login' })).toBeHidden({ timeout: 10_000 });

    // Navigate: Profile → Menu → Settings → Delete Account.
    await page.getByRole('button', { name: 'Profile' }).click();
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('button', { name: 'Delete Account' }).click();
    await expect(page.getByRole('heading', { name: 'Delete Account' })).toBeVisible();

    // Confirm button is disabled until the exact username + a password are filled.
    const confirmBtn = page.getByRole('button', { name: 'Permanently Delete My Account' });
    await expect(confirmBtn).toBeDisabled();
    await page.getByPlaceholder('Your username').fill('wrong-name');
    await page.getByPlaceholder('Enter your password').fill(u.password);
    await expect(confirmBtn).toBeDisabled();
    await page.getByPlaceholder('Your username').fill(u.username);
    await expect(confirmBtn).toBeEnabled();

    // Click → themed confirm dialog → confirm.
    await confirmBtn.click();
    await expect(page.getByRole('alertdialog')).toBeVisible();
    await page.getByRole('button', { name: 'Yes, delete forever' }).click();

    // App swaps to Auth once `user` becomes null.
    await expect(page.getByRole('heading', { name: 'Login' })).toBeVisible({ timeout: 10_000 });
  });
});

test.describe('Profile of Profiles: agency roster + talent backlink', () => {
  test('agency profile payload includes talents; talent payload includes agency', async ({ request, playwright }) => {
    const agency = await seedVerifiedLoggedIn(request);
    const upgrade = await request.post(`${API}/auth/account/upgrade/`, {
      data: { account_type: 'agency', agency_tier: 'tier1' },
    });
    expect(upgrade.status()).toBe(200);
    const inviteRes = await request.post(`${API}/auth/agency/invite-link/`, {});
    const inviteCode = (await inviteRes.json()).invite_code;

    const talentCtx = await playwright.request.newContext();
    const talent = uniqueUser('agt');
    const s = await talentCtx.post(`${API}/auth/register/agency-talent/`, {
      data: {
        username: talent.username, email: talent.email,
        password: talent.password, password_confirm: talent.password,
        invite_code: inviteCode,
      },
    });
    expect(s.status()).toBe(201);
    await talentCtx.dispose();

    // Agency profile response includes the talent roster.
    const agencyProfile = await request.get(`${API}/auth/profile/${agency.username}/`);
    const ap = (await agencyProfile.json()).profile;
    expect(ap.account_type).toBe('agency');
    expect(Array.isArray(ap.agency_talents)).toBe(true);
    const talentUsernames = ap.agency_talents.map((t) => t.username);
    expect(talentUsernames).toContain(talent.username);
    // The card includes just what the UI needs — no email.
    const card = ap.agency_talents.find((t) => t.username === talent.username);
    expect(card.email).toBeUndefined();
    expect(card).toHaveProperty('post_count');

    // Talent profile response includes the agency backlink.
    const talentProfile = await request.get(`${API}/auth/profile/${talent.username}/`);
    const tp = (await talentProfile.json()).profile;
    expect(tp.account_type).toBe('agency_talent');
    expect(tp.agency?.username).toBe(agency.username);
  });

  test('non-agency profiles omit both fields', async ({ request }) => {
    const u = await seedVerifiedLoggedIn(request);
    const res = await request.get(`${API}/auth/profile/${u.username}/`);
    const p = (await res.json()).profile;
    // Fields are always present in the serializer but null for `user` accounts.
    expect(p.agency).toBeNull();
    expect(p.agency_talents).toBeNull();
  });

  test('hidden talents are excluded from the public roster', async ({ request, playwright }) => {
    const agency = await seedVerifiedLoggedIn(request);
    await request.post(`${API}/auth/account/upgrade/`, {
      data: { account_type: 'agency', agency_tier: 'tier1' },
    });
    const inviteCode = (await (await request.post(`${API}/auth/agency/invite-link/`, {})).json()).invite_code;

    const publicCtx = await playwright.request.newContext();
    const publicTalent = uniqueUser('pubt');
    await publicCtx.post(`${API}/auth/register/agency-talent/`, {
      data: {
        username: publicTalent.username, email: publicTalent.email,
        password: publicTalent.password, password_confirm: publicTalent.password,
        invite_code: inviteCode,
      },
    });
    // (public profile is the default, so this talent shows up)

    // agency_talent can be public or hidden (not private). Hidden = unlisted;
    // the roster should NOT expose hidden talents to anonymous visitors.
    const hiddenCtx = await playwright.request.newContext();
    const hiddenTalent = uniqueUser('hidt');
    await hiddenCtx.post(`${API}/auth/register/agency-talent/`, {
      data: {
        username: hiddenTalent.username, email: hiddenTalent.email,
        password: hiddenTalent.password, password_confirm: hiddenTalent.password,
        invite_code: inviteCode,
      },
    });
    // Registration doesn't establish a session — log in first, then flip privacy.
    await hiddenCtx.post(`${API}/auth/login/`, {
      data: { username_or_email: hiddenTalent.email, password: hiddenTalent.password },
    });
    const pr = await hiddenCtx.patch(`${API}/auth/privacy/update/`, {
      data: { privacy_setting: 'hidden' },
    });
    expect(pr.status()).toBe(200);

    const ap = (await (await request.get(`${API}/auth/profile/${agency.username}/`)).json()).profile;
    const usernames = ap.agency_talents.map((t) => t.username);
    expect(usernames).toContain(publicTalent.username);
    expect(usernames).not.toContain(hiddenTalent.username);

    await publicCtx.dispose();
    await hiddenCtx.dispose();
  });
});
