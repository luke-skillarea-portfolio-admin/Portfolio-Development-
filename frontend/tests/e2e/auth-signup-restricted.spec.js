import { test, expect } from '@playwright/test';

const API = 'http://127.0.0.1:8000/api';

test.describe('Task 2: Public signup restricted to `user` type', () => {
  test('POST /register/talent/ returns 403', async ({ request }) => {
    const res = await request.post(`${API}/auth/register/talent/`, {
      data: {
        username: `blockt_${Date.now()}`,
        email: `blockt_${Date.now()}@example.com`,
        password: 'Passw0rd!AB',
        password_confirm: 'Passw0rd!AB',
      },
    });
    expect(res.status()).toBe(403);
    const body = await res.json();
    expect(body.error).toMatch(/restricted to user/i);
  });

  test('POST /register/agency/ returns 403', async ({ request }) => {
    const res = await request.post(`${API}/auth/register/agency/`, {
      data: {
        username: `blocka_${Date.now()}`,
        email: `blocka_${Date.now()}@example.com`,
        password: 'Passw0rd!AB',
        password_confirm: 'Passw0rd!AB',
      },
    });
    expect(res.status()).toBe(403);
    const body = await res.json();
    expect(body.error).toMatch(/restricted to user/i);
  });

  test('POST /register/user/ still succeeds (201)', async ({ request }) => {
    const stamp = Date.now();
    const res = await request.post(`${API}/auth/register/user/`, {
      data: {
        username: `okuser_${stamp}`,
        email: `okuser_${stamp}@example.com`,
        password: 'Passw0rd!AB',
        password_confirm: 'Passw0rd!AB',
      },
    });
    expect(res.status()).toBe(201);
    const body = await res.json();
    expect(body.verification_required).toBe(true);
  });
});
