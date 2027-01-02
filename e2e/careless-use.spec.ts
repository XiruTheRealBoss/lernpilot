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

test('Space after a click never ticks another lesson', async ({ page }) => {
  await page.goto('/tarefas');
  const open = page.locator('main input[type=checkbox]:enabled:not(:checked)');
  await expect(open.first()).toBeVisible();
  const before = await open.count();
  await open.first().click();
  await page.waitForTimeout(2500); // the list moves only when the taps stop
  await page.keyboard.press('Space');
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

for (const [pace, wait] of [['quick', 250], ['slow', 1500]] as const) test(`${pace} ticks on different lessons all count`, async ({ page }) => {
  await page.goto('/tarefas');
  const open = page.locator('main input[type=checkbox]:enabled:not(:checked)');
  await expect(open.nth(2)).toBeVisible();
  const before = await open.count();
  // from the top down: the list must not move up between two taps, or another lesson gets the tick
  const spots = [];
  const names = [];
  for (const i of [0, 1, 2]) {
    spots.push((await open.nth(i).boundingBox())!);
    names.push((await open.nth(i).getAttribute('aria-label'))!);
  }
  for (const box of spots) {
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(wait);
  }
  await expect(open).toHaveCount(before - 3);
  for (const name of names) await expect(open.and(page.getByLabel(name, { exact: true }))).toHaveCount(0);
});

test('"Planejar" on Início opens the form of that test, and a new test has no teacher yet', async ({ page }) => {
  // On a Friday the made-up notice is about today, and a test today is opened, not planned.
  await page.clock.setFixedTime(new Date(2026, 11, 29, 10));
  await page.goto('/central');
  await page.getByRole('button', { name: /^Planejar: / }).first().click();
  await expect(page.getByRole('heading', { name: /^Anote o que cai na prova de / })).toBeFocused();
  await expect(page.getByLabel('Matéria')).not.toHaveValue('');
  await expect(page.getByRole('button', { name: 'Salvar', exact: true })).toBeInViewport();
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await page.getByRole('button', { name: 'Marcar prova' }).click();
  await expect(page.getByRole('combobox', { name: /Professor/ })).toHaveValue('');
});

test('the message about a ticked lesson names it and stays on the screen', async ({ page }) => {
  await page.goto('/tarefas');
  const box = page.getByRole('checkbox', { name: /resolver os exercícios/ });
  await box.click();
  const message = page.getByRole('status').filter({ hasText: 'Marcada como feita' });
  await expect(message).toContainText('resolver os exercícios');
  const area = (await message.locator('> div').boundingBox())!;
  expect(area.x).toBeGreaterThanOrEqual(0);
  expect(area.x + area.width).toBeLessThanOrEqual(page.viewportSize()!.width);
});

test('the logo of the demo leads to Início', async ({ page }) => {
  await page.goto('/notas');
  await page.locator('header .lp-design-brand').click();
  await expect(page).toHaveURL(/\/central/);
});
