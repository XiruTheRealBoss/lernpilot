import { expect, test } from '@playwright/test';

const token = 'g'.repeat(43);

test('a student makes a link, a guardian allows the account with it and takes that back', async ({ page }) => {
  let state = 'none';
  const sent: string[] = [];
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    const post = route.request().method() === 'POST';
    const answeredAt = state === 'none' ? null : '2027-01-02T08:00:00+00:00';
    if (path === '/guardian/answer') { const body = route.request().postDataJSON(); sent.push(route.request().postData()!); state = body.allowed ? 'allowed' : 'refused'; }
    const data: Record<string, unknown> = {
      '/auth/me': { user: { id: '00000000-0000-4000-8000-000000000001', email: 'ficticio@example.test' }, csrfToken: 'x'.repeat(43) },
      '/auth/csrf': { csrfToken: 'x'.repeat(43) }, '/tasks': { tasks: [] }, '/account/sessions': { sessions: [] },
      '/account/guardian': post ? { token, until: '2027-01-09T08:00:00+00:00' } : { state, needed: true, answeredAt, linkUntil: null },
      '/guardian/view': { account: 'f•••@example.test', state, answeredAt }, '/guardian/answer': { account: 'f•••@example.test', state, answeredAt: '2027-01-02T08:00:00+00:00' },
    };
    await route.fulfill(data[path] ? { json: { data: data[path] } } : { status: 404, json: { error: { code: 'NOT_FOUND', message: '' } } });
  });
  await page.goto('/account/data');
  await page.getByRole('button', { name: 'Criar link para o responsável' }).click();
  const link = await page.getByLabel('Mande este link para o seu responsável').inputValue();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await page.goto(link);
  await expect(page).toHaveURL('/guardian');
  await expect(page.getByText('f•••@example.test')).toBeVisible();
  await expect(page.getByText(/O que fica guardado/)).toBeVisible(); // what is allowed stands open above the question
  await page.getByRole('button', { name: 'Autorizar', exact: true }).click();
  expect(sent).toEqual([]); // not without saying who answers
  await page.getByLabel(/Sou mãe, pai ou responsável/).check();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Autorizar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Conta autorizada' })).toBeFocused();
  await page.getByRole('button', { name: 'Retirar a autorização' }).click();
  await expect(page.getByRole('heading', { name: 'Conta parada' })).toBeFocused();
  expect(sent.map(body => JSON.parse(body).allowed)).toEqual([true, false]);
});
