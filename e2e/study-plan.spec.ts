import { expect, test } from '@playwright/test';

const user = { id: '00000000-0000-4000-8000-000000000001', email: 'ficticio@example.test' };
const day = (ahead: number) => { const date = new Date(); date.setDate(date.getDate() + ahead); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; };

test('a study plan is made, ticked off and still there after a reload', async ({ page }) => {
  const exam = { id: '00000000-0000-4000-9000-000000000001', title: 'Prova de Matemática', scheduledOn: day(6), subjectId: null, periodId: null, createdAt: '2027-01-02T12:00:00Z', updatedAt: '2027-01-02T12:00:00Z' };
  let sessions: { id: string; day: string; kind: string; topic: string; done: boolean }[] = [];
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1/', '');
    const method = route.request().method();
    const reply = (data: unknown) => route.fulfill({ json: { data } });
    if (path === 'auth/me') return reply({ user, csrfToken: 'x'.repeat(43) });
    if (path === 'exams') return reply({ exams: [exam] });
    if (path === 'grades/catalog') return reply({ subjects: [], periods: [] });
    if (path === `exams/${exam.id}/plan` && method === 'POST') {
      const body = route.request().postDataJSON() as { topics: string[]; sessions: { day: string; kind: string; topic: number }[] };
      sessions = body.sessions.map((item, index) => ({ ...item, topic: body.topics[item.topic], id: `00000000-0000-4000-9000-1${String(index).padStart(11, '0')}`, done: false }));
    }
    if (path === `exams/${exam.id}/plan`) return reply({ sessions });
    if (method === 'PATCH') { sessions.find(item => path.endsWith(item.id))!.done = route.request().postDataJSON().done; return reply({ saved: true }); }
    return route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND', message: '' } } });
  });
  await page.goto('/account/exams');
  const open = page.getByRole('button', { name: 'Plano de estudo de Prova de Matemática' });
  await open.click();
  const plan = page.getByRole('region', { name: 'Plano de estudo' });
  await plan.getByLabel(/O que cai na prova/).fill('Frações\nFunções\nGeometria');
  await plan.getByRole('button', { name: 'Criar plano' }).click();
  const days = plan.getByRole('list').first().locator(':scope > li');
  await expect(days.last().getByRole('checkbox')).toHaveCount(3);
  await expect(days.last()).not.toContainText('Estudar');
  await days.first().getByRole('checkbox').first().click();
  await expect(plan.getByText(/^1 de \d+ feitas$/)).toBeVisible();
  await page.reload();
  await open.click();
  await expect(plan.getByLabel('Estudar: Frações')).toBeChecked();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
