import { expect, test } from '@playwright/test';

const token = 'b2'.repeat(28);

// The API is answered by the test; the real e-mail flow is covered by tests/database/api-flow.test.ts.
test('a new account is activated through the link in the e-mail', async ({ page }) => {
  const sent: Record<string, unknown> = {};
  const requested: string[] = [];
  page.on('request', request => requested.push(request.url()));
  await page.route('**/api/v1/auth/**', async route => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1/auth/', '');
    if (route.request().method() === 'POST') sent[path] = route.request().postDataJSON();
    const replies: Record<string, { status: number; json: unknown }> = {
      csrf: { status: 200, json: { data: { csrfToken: 'c'.repeat(43) } } },
      register: { status: 202, json: { data: { accepted: true } } },
      'confirm-email': { status: 200, json: { data: { passwordChanged: true } } },
    };
    await route.fulfill(replies[path] ?? { status: 401, json: { error: { code: 'SESSION_EXPIRED', message: 'x', requestId: 'x' } } });
  });
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  await page.goto('/register');
  await page.getByLabel('E-mail de teste').fill('aluno-a@example.test');
  await page.getByLabel('Eu mesmo. Tenho 18 anos ou mais.').check();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Confirme seu e-mail' })).toBeFocused();
  expect(sent.register).toEqual({ email: 'aluno-a@example.test', consent: { allowedBy: 'adult', terms: '2027-01-02' } });
  await page.getByRole('button', { name: 'Enviar novo link' }).click();
  await expect(page.getByRole('status')).toContainText('enviamos um novo link');
  expect(await fits()).toBe(true);

  await page.goto(`/confirm-email#token=${token}`);
  await expect(page).toHaveURL('/confirm-email');
  expect(sent['confirm-email']).toBeUndefined();
  await page.getByLabel('Senha de teste').fill('fictional-fixture-only');
  await page.getByLabel('Repita a senha').fill('fictional-fixture-only');
  await page.getByRole('button', { name: 'Ativar conta' }).click();
  await expect(page.getByRole('heading', { name: 'Conta ativada' })).toBeVisible();
  expect(sent['confirm-email']).toEqual({ token, password: 'fictional-fixture-only' });
  expect(requested.filter(url => url.includes(token) && !new URL(url).hash.includes(token))).toEqual([]);
  expect(await fits()).toBe(true);
  await page.getByRole('link', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Autenticação de teste' })).toBeVisible();
});
