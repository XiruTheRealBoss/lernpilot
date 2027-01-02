import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

test('the own data comes as a table or complete, and asks for the password each time', async ({ page }) => {
  const data = { subjects: [], grade_entries: [], exams: [{ subject_id: null, title: 'Prova de História', scheduled_on: '2027-06-01' }], tasks: [] };
  const replies: Record<string, unknown> = {
    '/api/v1/auth/me': { user: { id: '00000000-0000-4000-8000-000000000001', email: 'ficticio@example.test' }, csrfToken: 'x'.repeat(43) },
    '/api/v1/account/sessions': { sessions: [] }, '/api/v1/account/export': { export: data },
  };
  await page.route('**/api/v1/**', route => route.fulfill({ json: { data: replies[new URL(route.request().url()).pathname] } }));
  await page.goto('/account/data');
  await page.getByText('Baixar meus dados').click();
  const form = page.locator('form').filter({ has: page.getByText('O que vai no arquivo?') });
  const download = async () => {
    await expect(form.getByLabel('Senha da conta')).toHaveValue('');
    await form.getByLabel('Senha da conta').fill('fictional-fixture-only');
    const [file] = await Promise.all([page.waitForEvent('download'), form.getByRole('button', { name: 'Baixar' }).click()]);
    return { name: file.suggestedFilename(), text: readFileSync(await file.path(), 'utf8') };
  };
  const table = await download();
  expect(table.name).toBe('lernpilot-notas-e-licoes.csv');
  expect(table.text).toContain('Prova;;Prova de História;2027-06-01');
  await form.getByLabel(/^Tudo o que a conta guarda/).check();
  const complete = await download();
  expect(complete.name).toBe('lernpilot-meus-dados.json');
  expect(JSON.parse(complete.text)).toEqual(data);
});
