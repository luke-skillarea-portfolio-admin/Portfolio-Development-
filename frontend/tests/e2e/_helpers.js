import { expect } from '@playwright/test';

export const API = 'http://127.0.0.1:8000/api';

export function uniqueUser(prefix = 'e2e') {
  const stamp = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  return {
    username: `${prefix}_${stamp}`,
    email: `${prefix}_${stamp}@example.com`,
    password: 'Passw0rd!AB',
  };
}

export async function apiSignup(request, u) {
  // Signup triggers an SMTP send (Gmail can take several seconds); allow more slack
  // than the default 10s so email latency doesn't manifest as a spurious test flake.
  const res = await request.post(`${API}/auth/register/user/`, {
    data: {
      username: u.username,
      email: u.email,
      password: u.password,
      password_confirm: u.password,
    },
    timeout: 30_000,
  });
  expect(res.status(), await res.text()).toBe(201);
  return res.json();
}

export async function apiFetchOtp(request, email) {
  const res = await request.get(`${API}/auth/_debug/otp/${encodeURIComponent(email)}/`);
  expect(res.status(), await res.text()).toBe(200);
  return res.json();
}

export async function apiVerify(request, email, code) {
  const res = await request.post(`${API}/auth/verify-email/`, {
    data: { email, code },
  });
  return { status: res.status(), body: await res.json() };
}

export async function apiRequestPasswordReset(request, email) {
  const res = await request.post(`${API}/auth/password-reset/request/`, {
    data: { email },
  });
  return { status: res.status(), body: await res.json() };
}

/**
 * Navigate a fresh page to the Auth screen. Handles the ~3s pre-home animation.
 */
export async function openAuthScreen(page) {
  await page.goto('/');
  const profileBtn = page.getByRole('button', { name: 'Profile' });
  await profileBtn.waitFor({ state: 'visible', timeout: 15_000 });
  await profileBtn.click();
  await expect(page.getByRole('heading', { name: /Login/i })).toBeVisible();
}
