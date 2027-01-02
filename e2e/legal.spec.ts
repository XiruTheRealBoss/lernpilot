import { expect, test } from '@playwright/test';

test('terms and privacy open without an account or the server, from the start page and the sign-up form', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', request => { if (request.url().includes('/api/')) asked.push(request.url()); });
  await page.goto('/termos');
  await expect(page.getByRole('heading', { level: 1, name: 'Termos de uso' })).toBeVisible();
  await expect(page.getByText(/^Versão \d{4}-\d{2}-\d{2}, vale a partir de/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('link', { name: 'Proteção de dados' }).click();
  await expect(page).toHaveURL('/protecao-de-dados');
  await expect(page.getByRole('heading', { level: 1, name: 'Proteção de dados' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('combobox').selectOption('de');
  await expect(page.getByRole('heading', { level: 1, name: 'Datenschutz' })).toBeVisible();
  expect(asked).toEqual([]);
  await page.goto('/register');
  for (const path of ['/termos', '/protecao-de-dados']) await expect(page.locator(`main a[href="${path}"][target="_blank"]`)).toBeVisible();
});
