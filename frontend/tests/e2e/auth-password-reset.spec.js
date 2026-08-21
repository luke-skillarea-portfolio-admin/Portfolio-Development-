import { test, expect } from '@playwright/test';
import { uniqueUser, apiSignup, apiFetchOtp, apiVerify, openAuthScreen } from './_helpers';

/** Seed a fully verified user via API so tests focus on the reset flow. */
async function seedVerifiedUser(request) {
  const u = uniqueUser('pr');
  await apiSignup(request, u);
  const { email_verification_code } = await apiFetchOtp(request, u.email);
  const verify = await apiVerify(request, u.email, email_verification_code);
  expect(verify.status).toBe(200);
  return u;
}

test.describe('Task 3: Password reset via OTP', () => {
  test('forgot → reset → login with new password', async ({ page, request }) => {
    const u = await seedVerifiedUser(request);
    const newPassword = 'BrandNew1!zzz';

    await openAuthScreen(page);
    await page.getByRole('button', { name: 'Forgot password?' }).click();
    await expect(page.getByRole('heading', { name: 'Forgot Password' })).toBeVisible();

    await page.getByLabel('Account Email').fill(u.email);
    await page.getByRole('button', { name: 'Send Code' }).click();

    await expect(page.getByRole('heading', { name: 'Reset Password' })).toBeVisible();
    await expect(page.getByRole('status')).toContainText(/6-digit code/i);

    const { password_reset_code } = await apiFetchOtp(request, u.email);
    expect(password_reset_code).toMatch(/^\d{6}$/);

    await page.getByLabel('6-digit code').fill(password_reset_code);
    await page.getByLabel('New Password', { exact: true }).fill(newPassword);
    await page.getByLabel('Confirm New Password').fill(newPassword);
    await page.getByRole('button', { name: 'Reset Password' }).click();

    // Success returns to Login with info banner.
    await expect(page.getByRole('heading', { name: 'Login' })).toBeVisible();
    await expect(page.getByRole('status')).toContainText(/log in with your new password/i);

    // Old password should NOT work.
    await page.getByLabel('Username or Email').fill(u.email);
    await page.getByLabel('Password', { exact: true }).fill(u.password);
    await page.getByRole('button', { name: 'Login' }).click();
    await expect(page.getByRole('alert')).toContainText(/invalid credentials/i);

    // New password should log in → Auth screen disappears.
    await page.getByLabel('Username or Email').fill(u.email);
    await page.getByLabel('Password', { exact: true }).fill(newPassword);
    await page.getByRole('button', { name: 'Login' }).click();
    await expect(page.getByRole('heading', { name: 'Login' })).toBeHidden({ timeout: 10_000 });
  });

  test('reset rejects mismatched new passwords', async ({ page, request }) => {
    const u = await seedVerifiedUser(request);
    await openAuthScreen(page);
    await page.getByRole('button', { name: 'Forgot password?' }).click();
    await page.getByLabel('Account Email').fill(u.email);
    await page.getByRole('button', { name: 'Send Code' }).click();
    await expect(page.getByRole('heading', { name: 'Reset Password' })).toBeVisible();

    const { password_reset_code } = await apiFetchOtp(request, u.email);
    await page.getByLabel('6-digit code').fill(password_reset_code);
    await page.getByLabel('New Password', { exact: true }).fill('Abcdefgh1!');
    await page.getByLabel('Confirm New Password').fill('Different1!');
    await page.getByRole('button', { name: 'Reset Password' }).click();
    await expect(page.getByRole('alert')).toContainText(/do not match/i);
  });

  test('reset rejects too-short password', async ({ page, request }) => {
    const u = await seedVerifiedUser(request);
    await openAuthScreen(page);
    await page.getByRole('button', { name: 'Forgot password?' }).click();
    await page.getByLabel('Account Email').fill(u.email);
    await page.getByRole('button', { name: 'Send Code' }).click();

    const { password_reset_code } = await apiFetchOtp(request, u.email);
    await page.getByLabel('6-digit code').fill(password_reset_code);
    await page.getByLabel('New Password', { exact: true }).fill('short1!');
    await page.getByLabel('Confirm New Password').fill('short1!');
    await page.getByRole('button', { name: 'Reset Password' }).click();
    await expect(page.getByRole('alert')).toContainText(/at least 8/i);
  });

  test('reset rejects wrong OTP', async ({ page, request }) => {
    const u = await seedVerifiedUser(request);
    await openAuthScreen(page);
    await page.getByRole('button', { name: 'Forgot password?' }).click();
    await page.getByLabel('Account Email').fill(u.email);
    await page.getByRole('button', { name: 'Send Code' }).click();

    await page.getByLabel('6-digit code').fill('000000');
    await page.getByLabel('New Password', { exact: true }).fill('BrandNew1!zzz');
    await page.getByLabel('Confirm New Password').fill('BrandNew1!zzz');
    await page.getByRole('button', { name: 'Reset Password' }).click();
    await expect(page.getByRole('alert')).toContainText(/incorrect/i);
  });

  test('reset request for unknown email returns generic success (no user leak)', async ({ page }) => {
    await openAuthScreen(page);
    await page.getByRole('button', { name: 'Forgot password?' }).click();
    await page.getByLabel('Account Email').fill(`nobody_${Date.now()}@example.com`);
    await page.getByRole('button', { name: 'Send Code' }).click();
    // We still move to reset mode with the generic info banner.
    await expect(page.getByRole('heading', { name: 'Reset Password' })).toBeVisible();
    await expect(page.getByRole('status')).toContainText(/if an account exists/i);
  });
});
