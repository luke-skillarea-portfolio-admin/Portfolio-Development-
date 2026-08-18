import { test, expect } from '@playwright/test';
import { API, uniqueUser, apiSignup, apiFetchOtp, apiVerify, openAuthScreen } from './_helpers';

/** Seed a verified user and return credentials. */
async function seedVerifiedUser(request) {
  const u = uniqueUser('cp');
  await apiSignup(request, u);
  const { email_verification_code } = await apiFetchOtp(request, u.email);
  const r = await apiVerify(request, u.email, email_verification_code);
  expect(r.status).toBe(200);
  return u;
}

/** Log in via UI, then navigate to Settings → Reset Password section. */
async function openSettingsPasswordSection(page, u) {
  await openAuthScreen(page);
  await page.getByLabel('Username or Email').fill(u.email);
  await page.getByLabel('Password', { exact: true }).fill(u.password);
  await page.getByRole('button', { name: 'Login' }).click();
  // Login lands on Feed. Auth heading disappears.
  await expect(page.getByRole('heading', { name: 'Login' })).toBeHidden({ timeout: 10_000 });

  await page.getByRole('button', { name: 'Profile' }).click();
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();

  await page.getByRole('button', { name: 'Reset Password' }).click();
  await expect(page.getByRole('heading', { name: 'Change Password' })).toBeVisible();
}

test.describe('Settings: change password (authenticated)', () => {
  test('happy path — current pw + new pw → success and new pw works', async ({ page, request }) => {
    const u = await seedVerifiedUser(request);
    const newPw = 'BrandNew1!' + Date.now().toString().slice(-4);

    await openSettingsPasswordSection(page, u);
    await page.getByPlaceholder('Enter current password').fill(u.password);
    await page.getByPlaceholder('Enter new password').fill(newPw);
    await page.getByPlaceholder('Confirm new password').fill(newPw);
    await page.getByRole('button', { name: 'Change Password' }).click();
    await expect(page.locator('.password-message.success')).toContainText(/changed successfully/i);

    // Verify: old pw rejected, new pw accepted (via API, independent context).
    const oldRes = await request.post(`${API}/auth/login/`, {
      data: { username_or_email: u.email, password: u.password },
    });
    expect(oldRes.status()).toBe(400);
    const newRes = await request.post(`${API}/auth/login/`, {
      data: { username_or_email: u.email, password: newPw },
    });
    expect(newRes.status()).toBe(200);
  });

  test('wrong current password shows server error', async ({ page, request }) => {
    const u = await seedVerifiedUser(request);
    await openSettingsPasswordSection(page, u);
    await page.getByPlaceholder('Enter current password').fill('WrongOldPass1!');
    await page.getByPlaceholder('Enter new password').fill('Fresh1234abc!');
    await page.getByPlaceholder('Confirm new password').fill('Fresh1234abc!');
    await page.getByRole('button', { name: 'Change Password' }).click();
    await expect(page.locator('.password-message.error')).toContainText(/current password is incorrect/i);
  });

  test('mismatched new passwords blocked client-side', async ({ page, request }) => {
    const u = await seedVerifiedUser(request);
    await openSettingsPasswordSection(page, u);
    await page.getByPlaceholder('Enter current password').fill(u.password);
    await page.getByPlaceholder('Enter new password').fill('Fresh1234abc!');
    await page.getByPlaceholder('Confirm new password').fill('Different1234!');
    await page.getByRole('button', { name: 'Change Password' }).click();
    await expect(page.locator('.password-message.error')).toContainText(/do not match/i);
  });

  test('short new password blocked client-side', async ({ page, request }) => {
    const u = await seedVerifiedUser(request);
    await openSettingsPasswordSection(page, u);
    await page.getByPlaceholder('Enter current password').fill(u.password);
    await page.getByPlaceholder('Enter new password').fill('short1!');
    await page.getByPlaceholder('Confirm new password').fill('short1!');
    await page.getByRole('button', { name: 'Change Password' }).click();
    await expect(page.locator('.password-message.error')).toContainText(/at least 8/i);
  });

  test('same-as-current new password rejected', async ({ page, request }) => {
    const u = await seedVerifiedUser(request);
    await openSettingsPasswordSection(page, u);
    await page.getByPlaceholder('Enter current password').fill(u.password);
    await page.getByPlaceholder('Enter new password').fill(u.password);
    await page.getByPlaceholder('Confirm new password').fill(u.password);
    await page.getByRole('button', { name: 'Change Password' }).click();
    await expect(page.locator('.password-message.error')).toContainText(/differ from your current/i);
  });

  test('unauthenticated request to endpoint is rejected (403)', async ({ request }) => {
    const res = await request.post(`${API}/auth/change-password/`, {
      data: { current_password: 'x', new_password: 'Fresh1234!', new_password_confirm: 'Fresh1234!' },
    });
    expect(res.status()).toBe(403);
  });
});
