import { expect, test } from '@playwright/test';

// Found by testers who used the app as carelessly as they could.

test('another page starts at its title', async ({ page }) => {
  await page.goto('/notas');
  await expect(page.getByRole('heading', { name: 'Notas', exact: true })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 500));
  await page.locator('.lp-design-tabbar').getByRole('button', { name: 'Avisos' }).click();
  await expect(page.getByRole('heading', { name: 'O que a escola mandou' })).toBeInViewport();
});

test('a double click ticks one lesson, not the next one too', async ({ page }) => {
  await page.goto('/tarefas');
  const open = page.locator('main input[type=checkbox]:enabled:not(:checked)');
  await expect(open.first()).toBeVisible();
  const before = await open.count();
  const box = (await open.first().boundingBox())!;
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2, { delay: 40 });
  await expect(page.getByText('Marcada como feita')).toBeVisible();
  await expect(open).toHaveCount(before - 1);
});

test('a new test cannot be in the past', async ({ page }) => {
  await page.goto('/provas');
  await page.getByRole('button', { name: 'Marcar prova' }).click();
  await page.getByLabel('Matéria').fill('Química');
  await page.getByLabel('Data', { exact: true }).fill('2001-01-01');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByLabel('Data', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Química' })).toHaveCount(0);
});

test('a grade off the scale is explained while it is typed', async ({ page }) => {
  await page.goto('/notas');
  await page.getByLabel(/Testar uma nota/).fill('-5');
  await expect(page.getByText('Digite um número de 0 a 10.')).toBeVisible();
});

test('quick ticks on different lessons all count', async ({ page }) => {
  await page.goto('/tarefas');
  const open = page.locator('main input[type=checkbox]:enabled:not(:checked)');
  await expect(open.nth(2)).toBeVisible();
  const before = await open.count();
  // from the last to the first: a ticked lesson then moves none of those still to tick
  const spots = [];
  for (const i of [2, 1, 0]) spots.push((await open.nth(i).boundingBox())!);
  for (const box of spots) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(open).toHaveCount(before - 3);
});
