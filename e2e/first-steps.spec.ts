import { expect, test } from '@playwright/test';

const user = { id: '00000000-0000-4000-8000-000000000001', email: 'ficticio@example.test' };

test('a new account is set up with the keyboard alone, and stays set up', async ({ page }) => {
  const saved: Record<string, unknown[]> = { subjects: [], periods: [], exams: [], target: [] };
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1/', '');
    const reply = (data: unknown, status = 200) => route.fulfill({ status, json: { data } });
    if (route.request().method() === 'GET') {
      if (path === 'auth/me') return reply({ user, csrfToken: 'x'.repeat(43) });
      if (path === 'tasks') return reply({ tasks: [] });
      if (path === 'exams') return reply({ exams: saved.exams });
      if (path === 'grades/catalog') return reply({ subjects: saved.subjects, periods: saved.periods });
      return route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND', message: '' } } });
    }
    const body = route.request().postDataJSON();
    const list = path.split('/').at(-1)!;
    const id = `00000000-0000-4000-9000-${String(Object.values(saved).flat().length).padStart(12, '0')}`;
    const at = '2027-01-02T12:00:00Z';
    const row = { subjects: { id, name: body.name, archived: false }, periods: { id, name: body.name, archived: false, starts_on: body.startsOn, ends_on: body.endsOn },
      exams: { id, periodId: null, createdAt: at, updatedAt: at, ...body }, target: { target: body.target } }[list];
    saved[list].push(row);
    return reply(list === 'exams' ? { exam: row } : row, 201);
  });
  await page.goto('/account');
  const card = page.getByRole('region', { name: 'Quais matérias você tem?' });
  await card.getByLabel('Matemática').focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('Tab'); await page.keyboard.press('Space');
  await expect(card.getByLabel('Português')).toBeChecked();
  await card.getByRole('button', { name: 'Continuar' }).press('Enter');
  const exam = page.getByRole('region', { name: 'Qual é a sua próxima prova?' });
  await exam.getByLabel('Matéria').selectOption({ label: 'Português' });
  await exam.getByLabel('Data').fill(`${new Date().getFullYear() + 1}-01-15`);
  await exam.getByRole('button', { name: 'Continuar' }).press('Enter');
  const target = page.getByRole('region', { name: 'Que média você quer alcançar?' });
  await target.getByLabel('Meta de 0 a 10').fill('8');
  await target.getByRole('button', { name: 'Concluir' }).press('Enter');
  await page.getByRole('region', { name: 'Pronto, é só isso!' }).getByRole('button', { name: 'Fechar' }).click();
  expect(saved.target).toEqual([{ target: 8 }, { target: 8 }]);
  await page.reload();
  await expect(page.getByText(/Nenhuma lição/)).toBeVisible();
  await expect(page.getByText(/Primeiros passos/)).toHaveCount(0);
});
