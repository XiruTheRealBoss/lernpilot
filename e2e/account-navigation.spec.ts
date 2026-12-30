import { expect, test } from '@playwright/test';

const user = { id: '00000000-0000-4000-8000-000000000001', email: 'ficticio@example.test' };
const replies: Record<string, unknown> = {
  '/api/v1/auth/me': { user, csrfToken: 'x'.repeat(43) },
  '/api/v1/tasks': { tasks: [] },
  '/api/v1/grades/catalog': { subjects: [], periods: [] },
  '/api/v1/exams': { exams: [], complete: true },
};

test('changing account pages neither reloads the document nor shows the sign-in view', async ({ page }) => {
  await page.route('**/api/v1/**', async route => {
    const data = replies[new URL(route.request().url()).pathname];
    await new Promise(resolve => setTimeout(resolve, 300));
    await route.fulfill(data ? { json: { data } } : { status: 404, json: { error: { code: 'NOT_FOUND', message: '' } } });
  });
  // Notes every document and any sign-in view that was in the page, even for a moment.
  const seen: string[] = [];
  await page.exposeFunction('note', (what: string) => { seen.push(what); });
  await page.addInitScript(() => {
    const note = (window as unknown as { note: (what: string) => void }).note;
    note('document');
    new MutationObserver(() => { if (document.querySelector('.lp-account')) note('sign-in'); })
      .observe(document, { childList: true, subtree: true });
  });

  await page.goto('/account');
  await expect(page.getByRole('region', { name: 'Área protegida' })).toBeVisible();
  const menu = page.getByRole('navigation', { name: 'Seções' });
  await menu.getByRole('link', { name: 'Provas' }).click();
  // A short wait shows no loading text: it is there for screen readers, but still transparent.
  await expect(page.getByText('Carregando…')).toHaveCSS('opacity', '0');
  await expect(page).toHaveURL('/account/exams');
  await expect(page.getByRole('heading', { name: 'Provas', level: 1 })).toBeVisible();
  await menu.getByRole('link', { name: 'Notas' }).click();
  await expect(page).toHaveURL('/account/grades');
  await page.getByRole('navigation', { name: 'Notas' }).getByRole('link', { name: 'Meu progresso' }).click();
  await expect(page.getByRole('heading', { name: 'Meu progresso' })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL('/account/grades');
  await menu.getByRole('link', { name: 'Tarefas' }).click();
  await expect(page.getByText(/Nenhuma tarefa/)).toBeVisible();
  expect(seen).toEqual(['document']);

  // A full reload waits for the session check without the sign-in view as well.
  await page.reload();
  await expect(page.getByRole('region', { name: 'Área protegida' })).toBeVisible();
  expect(seen).toEqual(['document', 'document']);
});
