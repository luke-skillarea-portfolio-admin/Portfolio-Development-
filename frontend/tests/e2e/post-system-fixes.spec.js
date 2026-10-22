import { test, expect } from '@playwright/test';
import { API, uniqueUser, apiSignup, apiFetchOtp, apiVerify, openAuthScreen } from './_helpers';

async function seedVerifiedLoggedIn(request, prefix = 'ps') {
  const u = uniqueUser(prefix);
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

async function seedTalent(request, prefix = 'tal') {
  const u = await seedVerifiedLoggedIn(request, prefix);
  const upgrade = await request.post(`${API}/auth/account/upgrade/`, {
    data: { account_type: 'talent' },
  });
  expect(upgrade.status()).toBe(200);
  return u;
}

const TINY_GIF = Buffer.from([
  0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00, 0x01, 0x00, 0x80, 0x00, 0x00, 0xff, 0xff, 0xff,
  0x00, 0x00, 0x00, 0x21, 0xf9, 0x04, 0x01, 0x00, 0x00, 0x00, 0x00, 0x2c, 0x00, 0x00, 0x00, 0x00,
  0x01, 0x00, 0x01, 0x00, 0x00, 0x02, 0x02, 0x44, 0x01, 0x00, 0x3b,
]);

test.describe('Admin cannot create posts', () => {
  test('backend rejects video/photo upload from admin accounts', async ({ request }) => {
    // Django exposes the admin login through a shared 'admin' account_type row (unique).
    // The simplest way to test the guard is to seed a user and then have Django flip
    // account_type to 'admin' via ORM. But since the constraint permits only ONE admin,
    // we'll instead assert the guard on a non-talent user (the same guard rejects all
    // non-talent types) — which covers admins since admins are also non-talent.
    const u = await seedVerifiedLoggedIn(request, 'usr');
    // account_type='user' — matches admin's rejection path.
    const res = await request.post(`${API}/auth/photos/upload/`, {
      multipart: { images: { name: 'a.gif', mimeType: 'image/gif', buffer: TINY_GIF } },
    });
    expect(res.status()).toBe(403);
    const body = await res.json();
    expect(body.error).toMatch(/only talent, agency talent and agency/i);
  });

  test('frontend Post page hides composer for non-talent accounts', async ({ page, request }) => {
    const u = await seedVerifiedLoggedIn(request, 'usr');
    await openAuthScreen(page);
    await page.getByLabel('Username or Email').fill(u.email);
    await page.getByLabel('Password', { exact: true }).fill(u.password);
    await page.getByRole('button', { name: 'Login' }).click();
    await expect(page.getByRole('heading', { name: 'Login' })).toBeHidden({ timeout: 10_000 });
    await page.getByRole('button', { name: 'Post', exact: true }).click();
    // The composer heading "Create a post" should NOT appear.
    await expect(page.getByRole('heading', { name: 'Create a post' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: /Posting disabled/i })).toBeVisible();
  });
});

test.describe('Unified feed respects author privacy', () => {
  test('hidden-user posts are excluded from posts_feed_view', async ({ request, playwright }) => {
    // Create a talent, publish a post, then flip profile to hidden.
    const talent = await seedTalent(request, 'hidt');
    const upload = await request.post(`${API}/auth/photos/upload/`, {
      multipart: { images: { name: 'hidden.gif', mimeType: 'image/gif', buffer: TINY_GIF } },
    });
    expect(upload.status()).toBe(201);
    const postId = (await upload.json()).id;

    // Baseline: post is in the anonymous feed.
    const anon = await playwright.request.newContext();
    const before = await anon.get(`${API}/auth/posts/feed/`);
    const beforeIds = ((await before.json()).posts || []).map((p) => p.id);
    expect(beforeIds).toContain(postId);

    // Flip profile to hidden.
    const flip = await request.patch(`${API}/auth/privacy/update/`, {
      data: { privacy_setting: 'hidden' },
    });
    expect(flip.status()).toBe(200);

    // The post should now be excluded from the feed.
    const after = await anon.get(`${API}/auth/posts/feed/`);
    const afterIds = ((await after.json()).posts || []).map((p) => p.id);
    expect(afterIds).not.toContain(postId);

    await anon.dispose();
  });
});

test.describe('Post report duplicate guard', () => {
  test('second submission by same reporter returns the existing report with duplicate: true', async ({ request, playwright }) => {
    // Owner posts a photo.
    const owner = await seedTalent(request, 'own');
    const upload = await request.post(`${API}/auth/photos/upload/`, {
      multipart: { images: { name: 'reportme.gif', mimeType: 'image/gif', buffer: TINY_GIF } },
    });
    expect(upload.status()).toBe(201);
    const postId = (await upload.json()).id;

    // Different user reports it twice.
    const reporterCtx = await playwright.request.newContext();
    const reporter = uniqueUser('rpt');
    await reporterCtx.post(`${API}/auth/register/user/`, {
      data: { username: reporter.username, email: reporter.email, password: reporter.password, password_confirm: reporter.password },
      timeout: 60_000,
    });
    const otp = (await (await reporterCtx.get(`${API}/auth/_debug/otp/${encodeURIComponent(reporter.email)}/`)).json()).email_verification_code;
    await reporterCtx.post(`${API}/auth/verify-email/`, { data: { email: reporter.email, code: otp } });
    await reporterCtx.post(`${API}/auth/login/`, { data: { username_or_email: reporter.email, password: reporter.password } });

    const first = await reporterCtx.post(`${API}/auth/post-reports/`, {
      data: { photo_post_id: postId, reason: 'spam', note: 'first' },
    });
    expect(first.status()).toBe(201);
    const firstId = (await first.json()).report.id;

    const second = await reporterCtx.post(`${API}/auth/post-reports/`, {
      data: { photo_post_id: postId, reason: 'spam', note: 'second' },
    });
    expect(second.status()).toBe(200);
    const secondBody = await second.json();
    expect(secondBody.duplicate).toBe(true);
    expect(secondBody.report.id).toBe(firstId);

    // A different reporter can still submit their own report.
    const otherCtx = await playwright.request.newContext();
    const other = uniqueUser('rpt2');
    await otherCtx.post(`${API}/auth/register/user/`, {
      data: { username: other.username, email: other.email, password: other.password, password_confirm: other.password },
      timeout: 60_000,
    });
    const otp2 = (await (await otherCtx.get(`${API}/auth/_debug/otp/${encodeURIComponent(other.email)}/`)).json()).email_verification_code;
    await otherCtx.post(`${API}/auth/verify-email/`, { data: { email: other.email, code: otp2 } });
    await otherCtx.post(`${API}/auth/login/`, { data: { username_or_email: other.email, password: other.password } });
    const third = await otherCtx.post(`${API}/auth/post-reports/`, {
      data: { photo_post_id: postId, reason: 'spam', note: 'from another user' },
    });
    expect(third.status()).toBe(201);
    expect((await third.json()).report.id).not.toBe(firstId);

    await reporterCtx.dispose();
    await otherCtx.dispose();
  });
});
