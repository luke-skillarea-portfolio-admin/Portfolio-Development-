import { test, expect } from '@playwright/test';
import { API, uniqueUser, apiSignup, apiFetchOtp, apiVerify } from './_helpers';

const TINY_GIF = Buffer.from([
  0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00, 0x01, 0x00, 0x80, 0x00, 0x00, 0xff, 0xff, 0xff,
  0x00, 0x00, 0x00, 0x21, 0xf9, 0x04, 0x01, 0x00, 0x00, 0x00, 0x00, 0x2c, 0x00, 0x00, 0x00, 0x00,
  0x01, 0x00, 0x01, 0x00, 0x00, 0x02, 0x02, 0x44, 0x01, 0x00, 0x3b,
]);

async function seedLoggedInTalent(request, prefix = 'mh') {
  const u = uniqueUser(prefix);
  await apiSignup(request, u);
  const otp = (await apiFetchOtp(request, u.email)).email_verification_code;
  await apiVerify(request, u.email, otp);
  await request.post(`${API}/auth/login/`, {
    data: { username_or_email: u.email, password: u.password },
  });
  const up = await request.post(`${API}/auth/account/upgrade/`, { data: { account_type: 'talent' } });
  expect(up.status()).toBe(200);
  return u;
}

test.describe('Photo favorite: backend accepts photo_post_id', () => {
  test('toggle_favorite on a PHOTO post round-trips (add → check → remove)', async ({ request }) => {
    await seedLoggedInTalent(request, 'phfav');
    const up = await request.post(`${API}/auth/photos/upload/`, {
      multipart: { images: { name: 'f.gif', mimeType: 'image/gif', buffer: TINY_GIF } },
    });
    expect(up.status()).toBe(201);
    const photoPostId = (await up.json()).id;

    // First toggle: add.
    const add = await request.post(`${API}/auth/favorites/toggle/`, {
      data: { photo_post_id: photoPostId },
    });
    expect(add.status()).toBe(201);
    expect((await add.json()).favorited).toBe(true);

    // Second toggle: remove.
    const remove = await request.post(`${API}/auth/favorites/toggle/`, {
      data: { photo_post_id: photoPostId },
    });
    expect(remove.status()).toBe(200);
    expect((await remove.json()).favorited).toBe(false);
  });

  test('providing neither field is 400', async ({ request }) => {
    await seedLoggedInTalent(request, 'phfav2');
    const res = await request.post(`${API}/auth/favorites/toggle/`, { data: {} });
    expect(res.status()).toBe(400);
  });

  test('providing both fields is 400', async ({ request }) => {
    await seedLoggedInTalent(request, 'phfav3');
    const res = await request.post(`${API}/auth/favorites/toggle/`, {
      data: { video_id: 1, photo_post_id: 1 },
    });
    expect(res.status()).toBe(400);
  });

  test('check-favorite endpoint reflects photo favorite state', async ({ request }) => {
    await seedLoggedInTalent(request, 'ckf');
    const up = await request.post(`${API}/auth/photos/upload/`, {
      multipart: { images: { name: 'ck.gif', mimeType: 'image/gif', buffer: TINY_GIF } },
    });
    expect(up.status()).toBe(201);
    const id = (await up.json()).id;

    // Not favorited yet.
    let check = await request.get(`${API}/auth/favorites/check/${id}/?type=photo`);
    expect(check.status()).toBe(200);
    expect((await check.json()).is_favorited).toBe(false);

    // Add favorite.
    await request.post(`${API}/auth/favorites/toggle/`, { data: { photo_post_id: id } });

    // Now favorited.
    check = await request.get(`${API}/auth/favorites/check/${id}/?type=photo`);
    expect((await check.json()).is_favorited).toBe(true);
  });

  test('video path still works unchanged', async ({ request }) => {
    // Video path requires a real Video row with GCS/local storage; we already
    // cover video favorite via the existing feed tests. Verify the endpoint
    // rejects a non-existent video id with 404 rather than 400 (proves the
    // video branch is still reached).
    await seedLoggedInTalent(request, 'phfav4');
    const res = await request.post(`${API}/auth/favorites/toggle/`, {
      data: { video_id: 999999 },
    });
    expect(res.status()).toBe(404);
  });
});
