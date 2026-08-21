import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { API, uniqueUser, apiSignup, apiFetchOtp, apiVerify, openAuthScreen } from './_helpers';

/** Seed a talent-typed user: signup → verify → upgrade. Returns { creds, request }. */
async function seedTalentUser(request) {
  const u = uniqueUser('tal');
  await apiSignup(request, u);
  const { email_verification_code } = await apiFetchOtp(request, u.email);
  const v = await apiVerify(request, u.email, email_verification_code);
  expect(v.status).toBe(200);
  // apiVerify's server side logs the user in on this request context.
  const login = await request.post(`${API}/auth/login/`, {
    data: { username_or_email: u.email, password: u.password },
  });
  expect(login.status()).toBe(200);
  const upgrade = await request.post(`${API}/auth/account/upgrade/`, {
    data: { account_type: 'talent' },
  });
  expect(upgrade.status(), await upgrade.text()).toBe(200);
  return u;
}

/** Log in a browser page as a talent user and open the Post page. */
async function loginAndOpenPost(page, u) {
  await openAuthScreen(page);
  await page.getByLabel('Username or Email').fill(u.email);
  await page.getByLabel('Password', { exact: true }).fill(u.password);
  await page.getByRole('button', { name: 'Login' }).click();
  await expect(page.getByRole('heading', { name: 'Login' })).toBeHidden({ timeout: 10_000 });
  // Bottom nav "Post" button opens the composer.
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Create a post' })).toBeVisible();
}

test.describe('Post upload UI — client-side validation', () => {
  test('too-large file is rejected before upload', async ({ page, request }) => {
    const u = await seedTalentUser(request);
    await loginAndOpenPost(page, u);

    // Playwright caps inline buffers at 50MB, so write a 301MB sparse file to a temp path
    // and hand the path to setInputFiles.
    const tmpPath = path.join(os.tmpdir(), `pw-oversize-${Date.now()}.mp4`);
    const fd = fs.openSync(tmpPath, 'w');
    try {
      // Sparse write: seek to end and write one byte — takes ~ms even for 301MB on NTFS/ext4.
      fs.writeSync(fd, Buffer.from([0x00]), 0, 1, 301 * 1024 * 1024 - 1);
    } finally {
      fs.closeSync(fd);
    }
    try {
      await page.locator('input[type=file]').setInputFiles(tmpPath);
      await expect(page.getByRole('alert')).toContainText(/max upload size/i);
      await expect(page.getByRole('button', { name: /choose files or drop them here/i })).toBeVisible();
    } finally {
      fs.rmSync(tmpPath, { force: true });
    }
  });

  test('unsupported format is rejected', async ({ page, request }) => {
    const u = await seedTalentUser(request);
    await loginAndOpenPost(page, u);

    await page.locator('input[type=file]').setInputFiles({
      name: 'evil.svg',
      mimeType: 'image/svg+xml',
      buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
    });
    await expect(page.getByRole('alert')).toContainText(/not a supported format/i);
  });

  test('GIF is accepted and shown in the gallery', async ({ page, request }) => {
    const u = await seedTalentUser(request);
    await loginAndOpenPost(page, u);

    // Smallest valid GIF (1x1 transparent). Enough for the client to accept the type.
    const gifBytes = Buffer.from([
      0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00, 0x01, 0x00, 0x80, 0x00, 0x00, 0xff, 0xff, 0xff,
      0x00, 0x00, 0x00, 0x21, 0xf9, 0x04, 0x01, 0x00, 0x00, 0x00, 0x00, 0x2c, 0x00, 0x00, 0x00, 0x00,
      0x01, 0x00, 0x01, 0x00, 0x00, 0x02, 0x02, 0x44, 0x01, 0x00, 0x3b,
    ]);
    await page.locator('input[type=file]').setInputFiles({
      name: 'tiny.gif',
      mimeType: 'image/gif',
      buffer: gifBytes,
    });
    // Gallery appears with an <img> thumbnail for the GIF.
    await expect(page.getByRole('img', { name: 'tiny.gif' })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Remove tiny\.gif$/ })).toBeVisible();
  });

  test('6th image is ignored with a warning; 5 accepted', async ({ page, request }) => {
    const u = await seedTalentUser(request);
    await loginAndOpenPost(page, u);

    const pngPixel = Buffer.from(
      '89504e470d0a1a0a0000000d494844520000000100000001080600000' +
      '01f15c4890000000d49444154789c6300010000000500010d0a2db40000000049454e44ae426082',
      'hex',
    );
    const files = Array.from({ length: 6 }, (_, i) => ({
      name: `img${i}.png`,
      mimeType: 'image/png',
      buffer: pngPixel,
    }));
    await page.locator('input[type=file]').setInputFiles(files);
    // 5 thumbnails accepted.
    for (let i = 0; i < 5; i++) {
      await expect(page.getByRole('img', { name: `img${i}.png` })).toBeVisible();
    }
    // 6th one not rendered.
    await expect(page.getByRole('img', { name: 'img5.png' })).toHaveCount(0);
    // Warning surfaced.
    await expect(page.getByRole('status')).toContainText(/max 5 images/i);
  });

  test('mixing a video with images is refused (extras ignored)', async ({ page, request }) => {
    const u = await seedTalentUser(request);
    await loginAndOpenPost(page, u);

    const pngPixel = Buffer.from(
      '89504e470d0a1a0a0000000d494844520000000100000001080600000' +
      '01f15c4890000000d49444154789c6300010000000500010d0a2db40000000049454e44ae426082',
      'hex',
    );
    // Pick an image first — mode becomes 'image'.
    await page.locator('input[type=file]').setInputFiles({
      name: 'first.png', mimeType: 'image/png', buffer: pngPixel,
    });
    await expect(page.getByRole('img', { name: 'first.png' })).toBeVisible();

    // Now try to add a video. It should be filtered out.
    await page.locator('input[type=file]').setInputFiles({
      name: 'later.mp4', mimeType: 'video/mp4', buffer: Buffer.from('fake'),
    });
    await expect(page.locator('video')).toHaveCount(0);
    await expect(page.getByRole('status')).toContainText(/single video OR up to 5/i);
  });

  test('Remove all clears the gallery back to the dropzone', async ({ page, request }) => {
    const u = await seedTalentUser(request);
    await loginAndOpenPost(page, u);

    const pngPixel = Buffer.from(
      '89504e470d0a1a0a0000000d494844520000000100000001080600000' +
      '01f15c4890000000d49444154789c6300010000000500010d0a2db40000000049454e44ae426082',
      'hex',
    );
    await page.locator('input[type=file]').setInputFiles({
      name: 'one.png', mimeType: 'image/png', buffer: pngPixel,
    });
    await expect(page.getByRole('img', { name: 'one.png' })).toBeVisible();
    await page.getByRole('button', { name: 'Remove all' }).click();
    await expect(page.getByRole('button', { name: /choose files or drop them here/i })).toBeVisible();
  });
});

test.describe('Post upload — backend validation', () => {
  test('/videos/upload/ returns 415 for SVG', async ({ request }) => {
    const u = await seedTalentUser(request);
    // request context already carries the session cookie from seedTalentUser's login.
    const res = await request.post(`${API}/auth/videos/upload/`, {
      multipart: {
        video: {
          name: 'not-really-video.svg',
          mimeType: 'image/svg+xml',
          buffer: Buffer.from('<svg/>'),
        },
      },
    });
    expect(res.status()).toBe(415);
    const body = await res.json();
    expect(body.error).toMatch(/unsupported file type/i);
    expect(body.allowed).toEqual(expect.arrayContaining(['video/mp4']));
    void u;
  });

  test('/photos/upload/ accepts and stores a GIF end-to-end', async ({ request }) => {
    await seedTalentUser(request);
    const gifBytes = Buffer.from([
      0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00, 0x01, 0x00, 0x80, 0x00, 0x00, 0xff, 0xff, 0xff,
      0x00, 0x00, 0x00, 0x21, 0xf9, 0x04, 0x01, 0x00, 0x00, 0x00, 0x00, 0x2c, 0x00, 0x00, 0x00, 0x00,
      0x01, 0x00, 0x01, 0x00, 0x00, 0x02, 0x02, 0x44, 0x01, 0x00, 0x3b,
    ]);
    const res = await request.post(`${API}/auth/photos/upload/`, {
      multipart: {
        images: { name: 'ok.gif', mimeType: 'image/gif', buffer: gifBytes },
      },
    });
    expect(res.status(), await res.text()).toBe(201);
    const body = await res.json();
    // Photo URL should now be served by Django's /media/ endpoint (local storage).
    const url = body?.images?.[0]?.image_url || '';
    expect(url).toContain('/media/user_photos/');
    // And the file is actually reachable.
    const fetched = await request.get(url);
    expect(fetched.status()).toBe(200);
  });

  test('/videos/upload/ returns 400 with no file', async ({ request }) => {
    await seedTalentUser(request);
    const res = await request.post(`${API}/auth/videos/upload/`, {
      multipart: {},
    });
    expect(res.status()).toBe(400);
    expect((await res.json()).error).toMatch(/no video provided/i);
  });

  test('/videos/upload/ returns 403 for non-talent account', async ({ request }) => {
    const u = uniqueUser('nontalent');
    await apiSignup(request, u);
    const { email_verification_code } = await apiFetchOtp(request, u.email);
    await apiVerify(request, u.email, email_verification_code);
    // fresh login to establish this request-context's cookie.
    const login = await request.post(`${API}/auth/login/`, {
      data: { username_or_email: u.email, password: u.password },
    });
    expect(login.status()).toBe(200);
    const res = await request.post(`${API}/auth/videos/upload/`, {
      multipart: { video: { name: 'x.mp4', mimeType: 'video/mp4', buffer: Buffer.from('fake') } },
    });
    expect(res.status()).toBe(403);
  });
});
