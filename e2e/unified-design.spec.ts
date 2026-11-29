import { expect, test } from '@playwright/test';

test('design entries and direct demo pages stay responsive and offline', async ({ page }, testInfo) => {
  const unwanted = new Set<string>();
  const errors: string[] = [];
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== 'http://127.0.0.1:5178' || url.pathname.startsWith('/api/')) {
      unwanted.add(url.origin + url.pathname);
      await route.abort();
      return;
    }
    await route.continue();
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('unified-test-seeded')) {
      localStorage.setItem('lernpilot_access_token', 'synthetic-expired-token');
      sessionStorage.setItem('unified-test-seeded', '1');
    }
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const landing = page.locator('.lp-design-landing');
  await expect(landing).toBeVisible();
  await expect(landing.locator('.lp-design-books span').first()).toHaveCSS('animation-name', 'none');
  expect(await page.evaluate(() => localStorage.getItem('lernpilot_access_token'))).toBeNull();
  await expect(landing.locator('a[href="/account"], a[href="/login"]').first()).toBeVisible();
  await page.screenshot({ path: `artifacts/unified-design/landing-${testInfo.project.name}.png` });
  await landing.locator('a[href="/demo"]').first().click();
  await expect(page.getByText('Demonstração isolada — somente dados fictícios')).toBeVisible();
  await expect(page.locator('.lp-design-shell')).toBeVisible();
  await page.screenshot({ path: `artifacts/unified-design/dashboard-${testInfo.project.name}.png` });
  await page.goto('/estatisticas?profile=demo-b');
  await expect(page.getByRole('heading', { name: 'Seu semestre em números' })).toBeVisible();
  const toggle = page.getByRole('button', { name: 'Ver tabela' }).first();
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('table').first()).toBeVisible();
  await expect(page.getByLabel('Perfil fictício')).toHaveValue('demo-b');
  const mobileMenu = page.getByRole('button', { name: 'Abrir menu', exact: true });
  if (await mobileMenu.isVisible()) {
    await mobileMenu.click();
    await page.keyboard.press('Escape');
    await expect(mobileMenu).toBeFocused();
    await mobileMenu.click();
  }
  await page.getByRole('navigation', { name: 'Seções' }).getByRole('button', { name: 'Provas', exact: true }).click();
  await expect(page).toHaveURL(/\/provas\?profile=demo-b$/);
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Seu semestre em números' })).toBeVisible();
  await toggle.click();
  await page.screenshot({ path: `artifacts/unified-design/statistics-${testInfo.project.name}.png`, fullPage: true });
  for (const [path, name] of [
    ['/tarefas', 'Painel de estudos de demonstração'],
    ['/provas', 'Próximas provas'],
    ['/notas', 'Notas · demonstração isolada'],
  ] as const) {
    await page.goto(path + '/');
    await expect(page.getByRole(path === '/tarefas' ? 'region' : 'heading', { name })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  expect([...unwanted]).toEqual([]);
  expect(errors).toEqual([]);
});
