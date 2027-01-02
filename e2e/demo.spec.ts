import { test, expect, type Page } from '@playwright/test';

async function selectSection(page: Page, name: string) {
  await expect(page.locator('.lp-design-shell')).toBeVisible();
  const menu = page.getByRole('button', { name: 'Abrir menu', exact: true });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: 'Seções' }).getByRole('button', { name, exact: true }).click();
}

/** The profile switch lives on the page behind the person icon. */
async function selectProfile(page: Page, profile: string) {
  await page.getByRole('button', { name: 'Privacidade', exact: true }).click();
  await page.getByLabel('Perfil de exemplo').selectOption(profile);
  await page.waitForURL((url) => url.searchParams.get('profile') === profile);
}

test('isolated demo works across tabs without external requests or credentials', async ({ page }, testInfo) => {
  const external: string[] = [];
  const dataRequests: string[] = [];
  const errors: string[] = [];
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith('/api/') || url.port === '54321') dataRequests.push(`${url.origin}${url.pathname}`);
    if (url.hostname !== '127.0.0.1' && url.hostname !== 'localhost') {
      external.push(url.origin);
      await route.abort();
    } else await route.continue();
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded-test')) {
      localStorage.setItem('lernpilot_access_token', 'synthetic-expired-token');
      sessionStorage.setItem('lyr_sess', 'synthetic-session');
      sessionStorage.setItem('seeded-test', 'yes');
    }
  });
  await page.goto('/?demo&profile=demo-a');
  await expect(page.getByText('Dados inventados: não digite nada real.')).toBeVisible();
  await selectSection(page, 'Lições');
  await page.getByRole('button', { name: /^Sem data / }).click();
  await expect(page.getByText('Projeto de Física - Movimento Uniforme', { exact: true })).toBeVisible();
  await page.screenshot({ path: `artifacts/demo-${testInfo.project.name}.png`, fullPage: true });
  expect(await page.evaluate(() => localStorage.getItem('lernpilot_access_token'))).toBeNull();
  expect(await page.evaluate(() => sessionStorage.getItem('lyr_sess'))).toBeNull();
  await selectSection(page, 'Notas');
  await expect(page.getByRole('heading', { name: 'Notas', exact: true })).toBeVisible();
  await page.screenshot({ path: `artifacts/grades-${testInfo.project.name}.png`, fullPage: true });
  await expect(page.locator('input[type=password]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Ano', exact: true }).click();
  await expect(page.getByText(/estimativa parcial/)).toBeVisible();
  await selectSection(page, 'Provas');
  await page.getByRole('button', { name: 'Marcar prova' }).click();
  await page.getByLabel('Matéria', { exact: true }).fill('Prova fictícia A');
  // always ahead: the form refuses a test in the past
  await page.getByLabel('Data', { exact: true }).fill(new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10));
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Prova fictícia A' })).toBeVisible();
  await selectProfile(page, 'demo-b');
  await selectSection(page, 'Provas');
  await expect(page.getByRole('heading', { name: 'Prova fictícia A' })).toHaveCount(0);
  await selectProfile(page, 'demo-a');
  await selectSection(page, 'Provas');
  await expect(page.getByRole('heading', { name: 'Prova fictícia A' })).toBeVisible();
  await selectSection(page, 'Provas');
  await page.getByRole('navigation', { name: 'Provas' }).getByRole('button', { name: 'Professores', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Professores', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Privacidade', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Minha conta', level: 1 })).toBeVisible();
  expect(external).toEqual([]);
  expect(dataRequests).toEqual([]);
  expect(errors).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('home preserves status, calendar, task notes and profile isolation', async ({ page }, testInfo) => {
  const external: string[] = [];
  const dataRequests: string[] = [];
  const errors: string[] = [];
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith('/api/') || url.port === '54321') dataRequests.push(`${url.origin}${url.pathname}`);
    if (!['127.0.0.1', 'localhost'].includes(url.hostname)) {
      external.push(url.origin);
      await route.abort();
    } else await route.continue();
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/tarefas?demo&profile=demo-a');
  await expect(page.getByRole('region', { name: 'Painel de estudos de demonstração' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Dias de estudo' }).getByRole('button')).toHaveCount(7);
  await page.getByRole('button', { name: /^Filtrar/ }).click();
  await page.getByLabel('Situação das lições').selectOption('sem_data');
  await page.getByRole('button', { name: /^Sem data / }).click();
  const title = 'Projeto de Física - Movimento Uniforme';
  const details = () => page.getByRole('button', { name: `Detalhes de "${title}"` });
  await details().click();
  await page.getByLabel(`Anotação de "${title}"`).fill('Somente anotação fictícia A');
  await page.getByRole('button', { name: 'Calendário', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Calendário semanal' })).toBeVisible();
  await expect(details()).toBeVisible();
  await page.screenshot({ path: `artifacts/home-${testInfo.project.name}.png`, fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await selectProfile(page, 'demo-b');
  await selectSection(page, 'Lições');
  await page.getByRole('button', { name: /^Sem data / }).click();
  await details().click();
  await expect(page.getByLabel(`Anotação de "${title}"`)).toHaveValue('');
  await selectProfile(page, 'demo-a');
  await selectSection(page, 'Lições');
  await page.getByRole('button', { name: /^Sem data / }).click();
  await expect(page.getByLabel(`Anotação de "${title}"`)).toHaveValue('Somente anotação fictícia A');
  await page.getByRole('button', { name: /^Filtrar/ }).click();
  await page.getByLabel('Situação das lições').selectOption('atrasado');
  await expect(details()).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Detalhes de "Lista de exercícios - Equações de 2º grau"' })).toBeVisible();
  expect(external).toEqual([]);
  expect(dataRequests).toEqual([]);
  expect(errors).toEqual([]);
});

test('week selection, completion and exam shortcut keep working', async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // A Friday: the test of the demo is always on the next one, and only on its own day does Início say "Ver prova" without a plan.
  await page.clock.setFixedTime(new Date(2027, 0, 1, 10));
  await page.goto('/tarefas?demo&profile=demo-a');
  const days = page.getByRole('navigation', { name: 'Dias de estudo' }).getByRole('button');
  await days.nth(1).click();
  await expect(days.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(days.nth(0)).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('region', { name: 'Lições de Amanhã' })).toBeVisible();
  const title = 'Lista de exercícios - Equações de 2º grau';
  const checkbox = page.getByRole('checkbox', { name: `Marcar "${title}" como feita` });
  await checkbox.click();
  await page.getByRole('button', { name: /^Feitas / }).click();
  await expect(checkbox).toBeChecked();
  await checkbox.press('Space'); // a second click this soon would be dropped as a double tap
  await expect(checkbox).not.toBeChecked();
  await page.screenshot({ path: `artifacts/home-focus-${testInfo.project.name}.png`, fullPage: true });
  await selectSection(page, 'Início');
  await page.getByRole('button', { name: /^Ver prova: / }).click();
  await expect(page.getByRole('heading', { name: 'Próximas provas' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('direct legacy paths fail closed, including without demo query', async ({ page, request }) => {
  await page.goto('/');
  await expect(page.locator('.lp-design-landing')).toBeVisible();
  for (const path of ['/api/login', '/api/boletim']) {
    const response = await request.post(path, { data: { username: 'synthetic', password: 'synthetic' } });
    expect(response.status()).toBe(410);
    expect(await response.json()).toMatchObject({ code: 'INTEGRATION_DISABLED' });
  }
  await page.goto('/notas.html');
  await expect(page.locator('input[type=password]')).toHaveCount(0);
  await expect(page.getByRole('link')).toHaveAttribute('href', '/?demo');
});
