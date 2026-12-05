import { expect, test } from '@playwright/test';

test('landing sign-in links work after the intro at desktop, tablet and phone sizes', async ({ page }, testInfo) => {
  test.setTimeout(60_000);
  const viewports = testInfo.project.name === 'mobile'
    ? [{ width: 390, height: 844 }]
    : [{ width: 1440, height: 900 }, { width: 768, height: 1180 }];

  for (const viewport of viewports) {
    await test.step(`${viewport.width} × ${viewport.height}`, async () => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.goto('/');
      const intro = page.locator('[data-lp-scene="intro"]');
      await expect(intro).toBeVisible();
      await page.getByRole('button', { name: 'Pular introdução' }).click();
      await expect(intro).toHaveCount(0, { timeout: 15_000 });

      const topSignIn = page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Entrar', exact: true });
      const login = page.getByRole('region', { name: 'Autenticação de teste' });
      await topSignIn.click({ timeout: 5_000 });
      await expect(page).toHaveURL('/account');
      await expect(login).toBeVisible();

      await page.goto('/');
      await topSignIn.focus();
      await expect(topSignIn).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL('/account');
      await expect(login).toBeVisible();

      for (const selector of ['header', '#cta']) {
        await page.goto('/');
        await page.locator(selector).getByRole('link', { name: 'Entrar com minha conta', exact: true }).click();
        await expect(page).toHaveURL('/account');
        await expect(login).toBeVisible();
      }
      await page.goto('/');
      await page.evaluate(() => sessionStorage.removeItem('lernpilot:landing-intro'));
    });
  }
});
