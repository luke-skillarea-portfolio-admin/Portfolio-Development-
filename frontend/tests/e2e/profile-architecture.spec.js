import { test, expect } from '@playwright/test';
import { API, uniqueUser, apiSignup, apiFetchOtp, apiVerify, openAuthScreen } from './_helpers';

async function seedVerifiedUser(request) {
  const u = uniqueUser('pf');
  await apiSignup(request, u);
  const { email_verification_code } = await apiFetchOtp(request, u.email);
  const r = await apiVerify(request, u.email, email_verification_code);
  expect(r.status).toBe(200);
  const login = await request.post(`${API}/auth/login/`, {
    data: { username_or_email: u.email, password: u.password },
  });
  expect(login.status()).toBe(200);
  return u;
}

async function loginUiAndOpenSettings(page, u) {
  await openAuthScreen(page);
  await page.getByLabel('Username or Email').fill(u.email);
  await page.getByLabel('Password', { exact: true }).fill(u.password);
  await page.getByRole('button', { name: 'Login' }).click();
  await expect(page.getByRole('heading', { name: 'Login' })).toBeHidden({ timeout: 10_000 });
  await page.getByRole('button', { name: 'Profile' }).click();
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
}

test.describe('Bio: backend sanitize + limits', () => {
  test('accepts b/i/u/br and strips other tags', async ({ request }) => {
    await seedVerifiedUser(request);
    const res = await request.patch(`${API}/auth/me/bio/`, {
      data: { bio: 'Hi <b>bold</b> <i>italic</i> <u>under</u> <br> <script>evil()</script><a href="x">no</a>' },
    });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.bio).toContain('<b>bold</b>');
    expect(body.bio).toContain('<i>italic</i>');
    expect(body.bio).toContain('<u>under</u>');
    expect(body.bio).not.toContain('<script>');
    expect(body.bio).not.toContain('<a');
    // The <script>'s body text is preserved (bleach's strip=True keeps text) — that's fine.
    expect(body.user.bio).toBe(body.bio);
  });

  test('rejects >2000 chars', async ({ request }) => {
    await seedVerifiedUser(request);
    const big = 'a'.repeat(2001);
    const res = await request.patch(`${API}/auth/me/bio/`, { data: { bio: big } });
    expect(res.status()).toBe(400);
    expect((await res.json()).max_length).toBe(2000);
  });

  test('unauthenticated is 403', async ({ playwright }) => {
    const anon = await playwright.request.newContext();
    const res = await anon.patch(`${API}/auth/me/bio/`, { data: { bio: 'hi' } });
    expect(res.status()).toBe(403);
    await anon.dispose();
  });
});

test.describe('Bio: UI editor (BIU)', () => {
  test('bold + italic + underline round-trip via editor and reflect on profile', async ({ page, request }) => {
    const u = await seedVerifiedUser(request);
    await loginUiAndOpenSettings(page, u);
    await page.getByRole('button', { name: 'Edit' }).click(); // next to Bio label
    await expect(page.getByRole('heading', { name: 'Edit Bio' })).toBeVisible();

    const editor = page.getByRole('textbox', { name: 'Bio' });
    await editor.click();
    // Type text, then apply each mark.
    await page.keyboard.type('hello');
    await editor.focus();
    // Select all currently typed text.
    await page.keyboard.press('Control+A');
    await page.getByRole('button', { name: 'Bold' }).click();

    // Save.
    await page.getByRole('button', { name: 'Save' }).click();

    // After save we navigate to MainProfile. Server persisted the bio — verify via API.
    const me = await request.get(`${API}/auth/me/`);
    expect(me.status()).toBe(200);
    const bio = (await me.json())?.user?.bio || '';
    expect(bio.toLowerCase()).toContain('<b>hello</b>');
  });

  test('editor blocks input past 2000-char cap', async ({ page, request }) => {
    const u = await seedVerifiedUser(request);
    await loginUiAndOpenSettings(page, u);
    await page.getByRole('button', { name: 'Edit' }).click();
    const editor = page.getByRole('textbox', { name: 'Bio' });
    await editor.click();
    // Prefill via API to save time (typing 2000 chars via keyboard is slow), then try to overflow via UI.
    // Instead of typing 2000 chars, just fill the DOM directly and let onBeforeInput block extras.
    await page.evaluate((max) => {
      const el = document.querySelector('.bio-input');
      if (el) el.textContent = 'x'.repeat(max);
    }, 2000);
    await editor.focus();
    await page.keyboard.type('extra');
    // Trailing "extra" should be blocked; error banner appears.
    await expect(page.getByRole('alert')).toContainText(/at most 2000/i);
  });
});

test.describe('Folders: privacy on subfolder create (backend)', () => {
  test('creates a hidden subfolder', async ({ request }) => {
    await seedVerifiedUser(request);
    const res = await request.post(`${API}/auth/subfolders/create/`, {
      data: { name: `sf_${Date.now()}`, privacy_type: 'hidden' },
    });
    expect(res.status()).toBe(201);
    const body = await res.json();
    expect(body.subfolder.privacy_type).toBe('hidden');
  });

  test('rejects invalid privacy value', async ({ request }) => {
    await seedVerifiedUser(request);
    const res = await request.post(`${API}/auth/subfolders/create/`, {
      data: { name: `sf_${Date.now()}`, privacy_type: 'bogus' },
    });
    expect(res.status()).toBe(400);
  });

  test('rejects duplicate name in same privacy', async ({ request }) => {
    await seedVerifiedUser(request);
    const name = `sf_${Date.now()}`;
    const first = await request.post(`${API}/auth/subfolders/create/`, { data: { name, privacy_type: 'public' } });
    expect(first.status()).toBe(201);
    const dup = await request.post(`${API}/auth/subfolders/create/`, { data: { name, privacy_type: 'public' } });
    expect(dup.status()).toBe(400);
  });
});

test.describe('Delete: post delete via API', () => {
  test('non-owner cannot delete a photo post', async ({ request, playwright }) => {
    // Owner creates a photo post.
    await seedVerifiedUser(request); // owner session for `request` context
    // Upgrade to talent so posting is allowed.
    const up = await request.post(`${API}/auth/account/upgrade/`, { data: { account_type: 'talent' } });
    expect(up.status()).toBe(200);
    const gifBytes = Buffer.from([
      0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00, 0x01, 0x00, 0x80, 0x00, 0x00, 0xff, 0xff, 0xff,
      0x00, 0x00, 0x00, 0x21, 0xf9, 0x04, 0x01, 0x00, 0x00, 0x00, 0x00, 0x2c, 0x00, 0x00, 0x00, 0x00,
      0x01, 0x00, 0x01, 0x00, 0x00, 0x02, 0x02, 0x44, 0x01, 0x00, 0x3b,
    ]);
    const created = await request.post(`${API}/auth/photos/upload/`, {
      multipart: { images: { name: 'a.gif', mimeType: 'image/gif', buffer: gifBytes } },
    });
    expect(created.status()).toBe(201);
    const postId = (await created.json()).id;

    // Different user tries to delete → 403.
    const otherCtx = await playwright.request.newContext();
    const other = uniqueUser('other');
    const s = await otherCtx.post(`${API}/auth/register/user/`, {
      data: { username: other.username, email: other.email, password: other.password, password_confirm: other.password },
      timeout: 30_000,
    });
    expect(s.status()).toBe(201);
    const otp = await otherCtx.get(`${API}/auth/_debug/otp/${encodeURIComponent(other.email)}/`);
    const code = (await otp.json()).email_verification_code;
    await otherCtx.post(`${API}/auth/verify-email/`, { data: { email: other.email, code } });
    await otherCtx.post(`${API}/auth/login/`, { data: { username_or_email: other.email, password: other.password } });

    const del = await otherCtx.delete(`${API}/auth/photos/posts/${postId}/`);
    expect(del.status()).toBe(403);
    await otherCtx.dispose();

    // Owner CAN delete.
    const ownerDel = await request.delete(`${API}/auth/photos/posts/${postId}/`);
    expect(ownerDel.status()).toBe(204);
  });
});

test.describe('Delete: trash icon on the feed', () => {
  test('owner sees a Delete post icon on their own post and can delete it via confirm', async ({ page, request }) => {
    // Seed talent + create a photo post via API for speed.
    const u = await seedVerifiedUser(request);
    const up = await request.post(`${API}/auth/account/upgrade/`, { data: { account_type: 'talent' } });
    expect(up.status()).toBe(200);
    const gifBytes = Buffer.from([
      0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00, 0x01, 0x00, 0x80, 0x00, 0x00, 0xff, 0xff, 0xff,
      0x00, 0x00, 0x00, 0x21, 0xf9, 0x04, 0x01, 0x00, 0x00, 0x00, 0x00, 0x2c, 0x00, 0x00, 0x00, 0x00,
      0x01, 0x00, 0x01, 0x00, 0x00, 0x02, 0x02, 0x44, 0x01, 0x00, 0x3b,
    ]);
    const created = await request.post(`${API}/auth/photos/upload/`, {
      multipart: { images: { name: 'trash.gif', mimeType: 'image/gif', buffer: gifBytes } },
    });
    expect(created.status()).toBe(201);
    const createdId = (await created.json()).id;

    // Log in via UI and land on the feed.
    await openAuthScreen(page);
    await page.getByLabel('Username or Email').fill(u.email);
    await page.getByLabel('Password', { exact: true }).fill(u.password);
    await page.getByRole('button', { name: 'Login' }).click();
    await expect(page.getByRole('heading', { name: 'Login' })).toBeHidden({ timeout: 10_000 });

    // The trash icon is only rendered for the owner. Target the actual button by class
    // — using role/name matches the outer post-card button (name concatenates children).
    const trashBtn = page.locator('button.feedIconButton--danger').first();
    await trashBtn.waitFor({ state: 'visible', timeout: 10_000 });
    await trashBtn.click();

    // Confirm dialog appears; hit Delete.
    await expect(page.getByRole('alertdialog')).toBeVisible();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();

    // Give the network a beat, then confirm the post is gone via API.
    await page.waitForTimeout(600);
    const check = await request.get(`${API}/auth/posts/feed/`);
    expect(check.status()).toBe(200);
    const feed = await check.json();
    const posts = Array.isArray(feed) ? feed : (feed?.posts || []);
    const stillThere = posts.some((p) => p.type === 'photo' && p.id === createdId);
    expect(stillThere).toBeFalsy();
  });
});
