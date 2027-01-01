import { expect, test } from '@playwright/test';

const token = 'a1'.repeat(28);

// The API is answered by the test; the real e-mail flow is covered by tests/database/api-flow.test.ts.
test('a forgotten password is replaced through the link in the e-mail', async ({ page }) => {
  const sent: Record<string, unknown> = {};
  const requested: string[] = [];
  page.on('request', request => requested.push(request.url()));
  await page.route('**/api/v1/auth/**', async route => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1/auth/', '');
    if (route.request().method() === 'POST') sent[path] = route.request().postDataJSON();
    const replies: Record<string, { status: number; json: unknown }> = {
      csrf: { status: 200, json: { data: { csrfToken: 'c'.repeat(43) } } },
      'forgot-password': { status: 202, json: { data: { accepted: true } } },
      'reset-password': { status: 200, json: { data: { passwordChanged: true } } },
    };
    await route.fulfill(replies[path] ?? { status: 401, json: { error: { code: 'SESSION_EXPIRED', message: 'x', requestId: 'x' } } });
  });
  await page.goto('/login');
  await page.getByRole('link', { name: 'Esqueci minha senha' }).click();
  await expect(page).toHaveURL('/forgot-password');
  await page.getByLabel('E-mail de teste terminado em .test').fill('aluno-a@example.test');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toContainText('Se existir uma conta');
  expect(sent['forgot-password']).toEqual({ email: 'aluno-a@example.test' });

  await page.goto(`/reset-password#token=${token}`);
  await expect(page).toHaveURL('/reset-password');
  await page.getByLabel('Nova senha de teste').fill('fictional-fixture-only');
  await page.getByLabel('Repita a nova senha').fill('fictional-fixture-only');
  await page.getByRole('button', { name: 'Salvar nova senha' }).click();
  await expect(page.getByRole('heading', { name: 'Senha trocada' })).toBeVisible();
  expect(sent['reset-password']).toEqual({ token, password: 'fictional-fixture-only' });
  expect(requested.filter(url => new URL(url).search.includes(token) || new URL(url).pathname.includes(token))).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('link', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Autenticação de teste' })).toBeVisible();
});
