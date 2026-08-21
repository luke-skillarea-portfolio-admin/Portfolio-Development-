import { test, expect } from '@playwright/test';
import { API, uniqueUser, apiSignup, apiFetchOtp, apiVerify, openAuthScreen } from './_helpers';

async function loginAndOpenSupport(page, request) {
  const u = uniqueUser('sup');
  await apiSignup(request, u);
  const { email_verification_code } = await apiFetchOtp(request, u.email);
  await apiVerify(request, u.email, email_verification_code);

  await openAuthScreen(page);
  await page.getByLabel('Username or Email').fill(u.email);
  await page.getByLabel('Password', { exact: true }).fill(u.password);
  await page.getByRole('button', { name: 'Login' }).click();
  await expect(page.getByRole('heading', { name: 'Login' })).toBeHidden({ timeout: 10_000 });

  // Profile → Menu → Support
  await page.getByRole('button', { name: 'Profile' }).click();
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Support', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Support' })).toBeVisible();
}

test.describe('Support: External Resources section', () => {
  test('SkillArea + CreatorCollabo links render with correct target and safe attrs', async ({ page, request }) => {
    await loginAndOpenSupport(page, request);

    // Section heading appears.
    await expect(page.getByText('External Resources')).toBeVisible();

    // SkillArea link points at the expected URL and opens in a new tab.
    const skillarea = page.getByRole('link', { name: /SkillArea\.com.*Find Work/i });
    await expect(skillarea).toBeVisible();
    await expect(skillarea).toHaveAttribute('href', 'https://skillarea.com/');
    await expect(skillarea).toHaveAttribute('target', '_blank');
    await expect(skillarea).toHaveAttribute('rel', /noopener/);
    await expect(skillarea).toHaveAttribute('rel', /noreferrer/);

    // CreatorCollabo link.
    const collabo = page.getByRole('link', { name: /CreatorCollabo\.org.*Find Events/i });
    await expect(collabo).toBeVisible();
    await expect(collabo).toHaveAttribute('href', 'https://creatorcollabo.org/');
    await expect(collabo).toHaveAttribute('target', '_blank');
    await expect(collabo).toHaveAttribute('rel', /noopener/);
    await expect(collabo).toHaveAttribute('rel', /noreferrer/);
  });
});
