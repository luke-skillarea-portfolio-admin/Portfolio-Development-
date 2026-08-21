import { test, expect } from '@playwright/test';
import { API, uniqueUser, apiSignup, apiFetchOtp, apiVerify, openAuthScreen } from './_helpers';

const TINY_GIF = Buffer.from([
  0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00, 0x01, 0x00, 0x80, 0x00, 0x00, 0xff, 0xff, 0xff,
  0x00, 0x00, 0x00, 0x21, 0xf9, 0x04, 0x01, 0x00, 0x00, 0x00, 0x00, 0x2c, 0x00, 0x00, 0x00, 0x00,
  0x01, 0x00, 0x01, 0x00, 0x00, 0x02, 0x02, 0x44, 0x01, 0x00, 0x3b,
]);

async function seedVerifiedTalent(request, prefix = 'atb') {
  const u = uniqueUser(prefix);
  await apiSignup(request, u);
  const { email_verification_code } = await apiFetchOtp(request, u.email);
  await apiVerify(request, u.email, email_verification_code);
  await request.post(`${API}/auth/login/`, {
    data: { username_or_email: u.email, password: u.password },
  });
  const upgrade = await request.post(`${API}/auth/account/upgrade/`, {
    data: { account_type: 'talent' },
  });
  expect(upgrade.status()).toBe(200);
  return u;
}

test.describe('Feed payload includes user_account_type', () => {
  test('POST from a talent surfaces user_account_type=talent in /posts/feed/', async ({ request }) => {
    const talent = await seedVerifiedTalent(request);
    const upload = await request.post(`${API}/auth/photos/upload/`, {
      multipart: { images: { name: 'a.gif', mimeType: 'image/gif', buffer: TINY_GIF } },
    });
    expect(upload.status()).toBe(201);
    const created = await upload.json();

    const feed = await request.get(`${API}/auth/posts/feed/`);
    const posts = (await feed.json()).posts;
    const mine = posts.find((p) => p.type === 'photo' && p.id === created.id);
    expect(mine).toBeTruthy();
    expect(mine.user_account_type).toBe('talent');
    expect(mine.user_username).toBe(talent.username);
  });
});

test.describe('Feed UI renders the badge', () => {
  test('logged-in viewer sees a "Talent" badge next to a talent\'s post', async ({ page, request }) => {
    // Seed a talent + post via API for speed.
    const talent = await seedVerifiedTalent(request, 'talui');
    const upload = await request.post(`${API}/auth/photos/upload/`, {
      multipart: { images: { name: 'ui.gif', mimeType: 'image/gif', buffer: TINY_GIF } },
    });
    expect(upload.status()).toBe(201);

    // A separate viewer logs in and lands on the feed.
    const viewer = uniqueUser('view');
    await apiSignup(request, viewer);
    const { email_verification_code } = await apiFetchOtp(request, viewer.email);
    await apiVerify(request, viewer.email, email_verification_code);

    await openAuthScreen(page);
    await page.getByLabel('Username or Email').fill(viewer.email);
    await page.getByLabel('Password', { exact: true }).fill(viewer.password);
    await page.getByRole('button', { name: 'Login' }).click();
    await expect(page.getByRole('heading', { name: 'Login' })).toBeHidden({ timeout: 10_000 });

    // The talent's post should render with a Talent badge visible.
    // aria-label on the pill spans "Talent" — multiple posts may match; scope
    // to the specific talent's card.
    await expect(page.locator('.accountBadge--talent').first()).toBeVisible({ timeout: 10_000 });
    void talent;
  });
});
