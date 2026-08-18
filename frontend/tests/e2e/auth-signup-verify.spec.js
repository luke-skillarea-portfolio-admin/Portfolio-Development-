import { test, expect } from '@playwright/test';
import { uniqueUser, apiFetchOtp, openAuthScreen } from './_helpers';

test.describe('Task 1: Email verification via OTP', () => {
  test('signup → verify → auto-login → feed', async ({ page, request }) => {
    const u = uniqueUser('sv');
    await openAuthScreen(page);

    // Switch to signup mode.
    await page.getByRole('button', { name: 'Sign up' }).click();
    await expect(page.getByRole('heading', { name: 'Create Account' })).toBeVisible();

    await page.getByLabel('Username').fill(u.username);
    await page.getByLabel('Email').fill(u.email);
    await page.getByLabel('Password', { exact: true }).fill(u.password);
    await page.getByLabel('Confirm Password').fill(u.password);
    await page.getByRole('button', { name: 'Create Account' }).click();

    // Should land in verify mode with info banner.
    await expect(page.getByRole('heading', { name: 'Verify Email' })).toBeVisible();
    await expect(page.getByRole('status')).toContainText(/verification code/i);

    // Grab the OTP from the debug endpoint.
    const { email_verification_code } = await apiFetchOtp(request, u.email);
    expect(email_verification_code).toMatch(/^\d{6}$/);

    await page.getByLabel('6-digit code').fill(email_verification_code);
    await page.getByRole('button', { name: 'Verify' }).click();

    // After verify, backend logs the user in → App swaps to Feed. Auth heading disappears.
    await expect(page.getByRole('heading', { name: 'Verify Email' })).toBeHidden({ timeout: 10_000 });
  });

  test('wrong OTP is rejected and can be retried', async ({ page, request }) => {
    const u = uniqueUser('wrongotp');
    await openAuthScreen(page);
    await page.getByRole('button', { name: 'Sign up' }).click();
    await page.getByLabel('Username').fill(u.username);
    await page.getByLabel('Email').fill(u.email);
    await page.getByLabel('Password', { exact: true }).fill(u.password);
    await page.getByLabel('Confirm Password').fill(u.password);
    await page.getByRole('button', { name: 'Create Account' }).click();

    await expect(page.getByRole('heading', { name: 'Verify Email' })).toBeVisible();

    await page.getByLabel('6-digit code').fill('000000');
    await page.getByRole('button', { name: 'Verify' }).click();
    await expect(page.getByRole('alert')).toContainText(/incorrect/i);

    // Retry with correct code.
    const { email_verification_code } = await apiFetchOtp(request, u.email);
    await page.getByLabel('6-digit code').fill(email_verification_code);
    await page.getByRole('button', { name: 'Verify' }).click();
    await expect(page.getByRole('heading', { name: 'Verify Email' })).toBeHidden({ timeout: 10_000 });
  });

  test('login with unverified account switches to verify mode', async ({ page, request }) => {
    // Create via API so no OTP is entered.
    const u = uniqueUser('unverified');
    const res = await request.post('http://127.0.0.1:8000/api/auth/register/user/', {
      data: {
        username: u.username, email: u.email,
        password: u.password, password_confirm: u.password,
      },
    });
    expect(res.status()).toBe(201);

    await openAuthScreen(page);
    await page.getByLabel('Username or Email').fill(u.username);
    await page.getByLabel('Password', { exact: true }).fill(u.password);
    await page.getByRole('button', { name: 'Login' }).click();

    await expect(page.getByRole('heading', { name: 'Verify Email' })).toBeVisible();
    await expect(page.getByRole('status')).toContainText(/verify your email/i);
  });

  test('signup rejects mismatched passwords client-side', async ({ page }) => {
    const u = uniqueUser('mismatch');
    await openAuthScreen(page);
    await page.getByRole('button', { name: 'Sign up' }).click();
    await page.getByLabel('Username').fill(u.username);
    await page.getByLabel('Email').fill(u.email);
    await page.getByLabel('Password', { exact: true }).fill(u.password);
    await page.getByLabel('Confirm Password').fill('DifferentPass!123');
    await page.getByRole('button', { name: 'Create Account' }).click();
    await expect(page.getByRole('alert')).toContainText(/do not match/i);
    // Still on signup page (not verify).
    await expect(page.getByRole('heading', { name: 'Create Account' })).toBeVisible();
  });

  test('signup rejects duplicate email', async ({ page, request }) => {
    const u = uniqueUser('dup');
    // Seed one account.
    await request.post('http://127.0.0.1:8000/api/auth/register/user/', {
      data: {
        username: u.username, email: u.email,
        password: u.password, password_confirm: u.password,
      },
    });
    await openAuthScreen(page);
    await page.getByRole('button', { name: 'Sign up' }).click();
    await page.getByLabel('Username').fill(u.username + '_2');
    await page.getByLabel('Email').fill(u.email);
    await page.getByLabel('Password', { exact: true }).fill(u.password);
    await page.getByLabel('Confirm Password').fill(u.password);
    await page.getByRole('button', { name: 'Create Account' }).click();
    await expect(page.getByRole('alert')).toContainText(/already exists/i);
  });
});
