import { expect, test } from '@playwright/test';

test('a page that does not open says so, offers a way back and reports only where it broke', async ({ page }) => {
  const reports: unknown[] = [];
  await page.route('**/api/v1/**', async route => {
    if (route.request().url().endsWith('/crashes')) { reports.push(route.request().postDataJSON()); await route.fulfill({ status: 202, json: { data: { received: true } } }); } else await route.abort();
  });
  await page.route('**/assets/LocalAccountApp-*.js', route => route.abort());
  await page.goto('/account/grades');
  await expect(page.getByRole('alert')).toContainText('Esta tela não abriu');
  await expect(page.getByRole('button', { name: 'Recarregar' })).toBeVisible();
  await expect.poll(() => reports).toEqual([{ kind: 'render', area: '/account/grades', name: 'TypeError', places: [] }]);
  await page.getByRole('link', { name: 'Página inicial' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('a part that got lost on the way is fetched again without asking the student', async ({ page }) => {
  let opened = 0;
  page.on('request', request => { if (request.isNavigationRequest()) opened++; });
  await page.route('**/api/v1/**', route => route.fulfill({ status: 401, json: { error: { code: 'UNAUTHENTICATED', message: '' } } }));
  await page.route('**/assets/LocalAccountApp-*.js', route => opened < 2 ? route.abort() : route.continue());
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Entrar', exact: true })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(opened).toBe(2);
});
