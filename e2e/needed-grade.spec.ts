import { expect, test } from '@playwright/test';

test('demo shows the needed grade next to the average without saving or sending it', async ({ page }) => {
  await page.goto('/notas');
  const field = page.getByRole('textbox', { name: 'Meta do ano' });
  await expect(field).toHaveValue('6');
  const requests: string[] = [];
  page.on('request', request => requests.push(request.url()));
  const stored = () => page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]));
  const before = await stored();
  // First semester 7; second semester ((4 + x) / 2 + 6) / 2 must reach 2 · target − 7.
  const maths = page.getByRole('listitem').filter({ hasText: 'Matemática' });
  await expect(maths.getByText('Precisa de 4,0', { exact: true })).toBeVisible();
  await field.fill('6,5');
  await expect(maths.getByText('Precisa de 8,0', { exact: true })).toBeVisible();
  await field.fill('7');
  await expect(maths.getByText('Meta fora de alcance')).toBeVisible();
  await field.fill('0');
  await expect(maths.getByText('Meta já garantida')).toBeVisible();
  await field.fill('11');
  await field.blur();
  await expect(page.getByText('Digite um número de 0 a 10.')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(requests).toEqual([]);
  expect(await stored()).toBe(before);
  await page.reload();
  await expect(field).toHaveValue('6');
});
