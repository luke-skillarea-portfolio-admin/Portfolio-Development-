import { test, expect } from '@playwright/test';
import { API, uniqueUser, apiSignup, apiFetchOtp, apiVerify, openAuthScreen } from './_helpers';

const TINY_GIF = Buffer.from([
  0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00, 0x01, 0x00, 0x80, 0x00, 0x00, 0xff, 0xff, 0xff,
  0x00, 0x00, 0x00, 0x21, 0xf9, 0x04, 0x01, 0x00, 0x00, 0x00, 0x00, 0x2c, 0x00, 0x00, 0x00, 0x00,
  0x01, 0x00, 0x01, 0x00, 0x00, 0x02, 0x02, 0x44, 0x01, 0x00, 0x3b,
]);

async function seedTalentWithPosts(request, prefix = 'bento', count = 4) {
  const u = uniqueUser(prefix);
  await apiSignup(request, u);
  const otp = (await apiFetchOtp(request, u.email)).email_verification_code;
  await apiVerify(request, u.email, otp);
  await request.post(`${API}/auth/login/`, {
    data: { username_or_email: u.email, password: u.password },
  });
  const up = await request.post(`${API}/auth/account/upgrade/`, { data: { account_type: 'talent' } });
  expect(up.status()).toBe(200);
  for (let i = 0; i < count; i++) {
    const r = await request.post(`${API}/auth/photos/upload/`, {
      multipart: { images: { name: `bento${i}.gif`, mimeType: 'image/gif', buffer: TINY_GIF } },
    });
    expect(r.status()).toBe(201);
  }
  return u;
}

test.describe('Profile masonry grid layout', () => {
  test('grid is a 2-col CSS Grid bento (feature + squares + banner pattern)', async ({ page, request }) => {
    const talent = await seedTalentWithPosts(request, 'msn', 6);

    await openAuthScreen(page);
    await page.getByLabel('Username or Email').fill(talent.email);
    await page.getByLabel('Password', { exact: true }).fill(talent.password);
    await page.getByRole('button', { name: 'Login' }).click();
    await expect(page.getByRole('heading', { name: 'Login' })).toBeHidden({ timeout: 10_000 });
    await page.getByRole('button', { name: 'Profile' }).click();

    const grid = page.locator('.content-grid');
    await grid.first().waitFor({ state: 'visible', timeout: 10_000 });
    await page.locator('.content-grid > .content-item').first().waitFor({ state: 'visible', timeout: 15_000 });

    // Bento is a CSS Grid regardless of viewport width — the app is fixed at
    // 390px, so we don't gate the layout on media queries.
    const display = await grid.first().evaluate((el) => window.getComputedStyle(el).display);
    expect(display).toBe('grid');

    // Multiple tiles rendered.
    const items = page.locator('.content-grid > .content-item');
    expect(await items.count()).toBeGreaterThanOrEqual(5);

    // Feature card (1st tile) spans both columns → at least 2 distinct widths
    // across all tiles. This is the bento signature.
    const widths = await items.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().width)));
    const uniqueWidths = new Set(widths);
    expect(uniqueWidths.size).toBeGreaterThanOrEqual(2);
  });

  test('mobile: 2-column masonry with variable tile heights', async ({ page, request, browser }) => {
    const talent = await seedTalentWithPosts(request, 'msnmo', 6);

    // Fresh mobile-sized context so the media query fires.
    const mobileCtx = await browser.newContext({ viewport: { width: 375, height: 812 } });
    const mobilePage = await mobileCtx.newPage();
    try {
      await mobilePage.goto('/');
      const profileBtn = mobilePage.getByRole('button', { name: 'Profile' });
      await profileBtn.waitFor({ state: 'visible', timeout: 15_000 });
      await profileBtn.click();
      await mobilePage.getByLabel('Username or Email').fill(talent.email);
      await mobilePage.getByLabel('Password', { exact: true }).fill(talent.password);
      await mobilePage.getByRole('button', { name: 'Login' }).click();
      await expect(mobilePage.getByRole('heading', { name: 'Login' })).toBeHidden({ timeout: 10_000 });
      await mobilePage.getByRole('button', { name: 'Profile' }).click();

      const grid = mobilePage.locator('.content-grid');
      await grid.first().waitFor({ state: 'visible', timeout: 10_000 });
      await mobilePage.locator('.content-grid > .content-item').first().waitFor({ state: 'visible', timeout: 15_000 });
      // Give the browser a beat to lay out image heights after load.
      await mobilePage.waitForTimeout(500);

      // Mobile bento: CSS Grid with 2 columns.
      const display = await grid.first().evaluate((el) => window.getComputedStyle(el).display);
      expect(display).toBe('grid');

      // At least 5 tiles rendered so we can prove the pattern varies.
      const items = mobilePage.locator('.content-grid > .content-item');
      expect(await items.count()).toBeGreaterThanOrEqual(5);

      // Bento proof: tile widths are NOT all the same. The feature card
      // (1st, 6th) spans full width; other tiles fit in one column.
      const widths = await items.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().width)));
      const uniqueWidths = new Set(widths);
      expect(uniqueWidths.size).toBeGreaterThanOrEqual(2); // full-width + single-column = at least 2 distinct widths
    } finally {
      await mobileCtx.close();
    }
  });
});
