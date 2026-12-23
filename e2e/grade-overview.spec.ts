import { expect, test, type Page } from '@playwright/test';

const notice = 'Visão geral não oficial das notas. Não é um boletim nem um documento da escola.';
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const email = 'ficticio@example.test';

/** Replaces the blocking print dialog; the sheet stays mounted until afterprint, as in a real print. */
async function stubPrint(page: Page) {
  await page.addInitScript(() => { window.print = () => { document.documentElement.dataset.printed = 'yes'; }; });
}
async function finishPrint(page: Page) {
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await expect(page.locator('.lp-overview-print')).toHaveCount(0);
}

test('demo overview prints only the labelled fictional sheet', async ({ page }, testInfo) => {
  await stubPrint(page);
  await page.goto('/notas');
  await expect(page.getByRole('button', { name: 'Salvar visão geral em PDF' })).toBeVisible();
  const requests: string[] = [];
  page.on('request', request => requests.push(request.url()));
  await page.getByRole('button', { name: 'Salvar visão geral em PDF' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-printed', 'yes');
  await page.emulateMedia({ media: 'print' });
  const sheet = page.locator('.lp-overview-print');
  await expect(sheet.locator('> thead .lp-overview-notice')).toHaveText(`${notice} Dados fictícios.`);
  await expect(sheet).not.toContainText('Simulação');
  await expect(page.locator('#root')).toBeHidden();
  const pdf = await page.pdf({ path: `artifacts/overview-demo-${testInfo.project.name}.pdf`, format: 'A4', preferCSSPageSize: true });
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  await page.emulateMedia({ media: null });
  await finishPrint(page);
  await expect(page.locator('#root')).toBeVisible();
  expect(requests).toEqual([]);
});

test('account overview spans pages, omits the e-mail and disappears when the session locks', async ({ page }, testInfo) => {
  await stubPrint(page);
  const entries = Array.from({ length: 70 }, (_, index) => ({
    id: uuid(100 + index), subject_id: uuid(2), period_id: uuid(3), label: `Avaliação ${index + 1}${index === 5 ? ' com um nome muito longo'.repeat(6) : ''}`,
    value: index === 3 ? null : 7.1234, scale_min: 0, scale_max: 10, weight: null, recorded_on: '2026-09-01', source: index === 69 ? 'simulated' : 'manual',
    grading_profile_id: uuid(4), category_id: uuid(5), grade_kind: 'assessment', fixture_external_id: null, fixture_version: null,
    personal_value: null, personal_weight: null, personal_basis_version: null,
  }));
  const replies: Record<string, unknown> = {
    '/api/v1/auth/me': { user: { id: uuid(1), email }, csrfToken: 'x'.repeat(43) },
    '/api/v1/grades/catalog': { subjects: [{ id: uuid(2), name: 'Matemática', archived: false }],
      periods: [{ id: uuid(3), name: '2º período', archived: false, starts_on: '2026-08-01', ends_on: '2026-12-01' }] },
    '/api/v1/grades': {
      profiles: [{ id: uuid(4), subject_id: uuid(2), period_id: uuid(3), based_on: null, origin: 'manual', external_version: null, created_at: '2026-08-01T00:00:00Z',
        rules: { mode: 'categories', scale: { min: 0, max: 10 }, rounding: { places: 4, method: 'half-away-from-zero' }, allowProvisional: true,
          missingWeight: 'equal', categories: [{ id: uuid(5), name: 'Provas', percent: 100 }] } }],
      entries, portalOriginalCalculation: null, conflictedGradeIds: [], profileConflict: false,
      calculation: { profileId: uuid(4), origin: 'personal', state: 'provisional', average: 7.1234, includedWeightPercent: 100, problems: [],
        parts: [{ id: uuid(5), name: 'Provas', percent: 100, mean: 7.1234, contribution: 7.1234, graded: 68, pending: 1, entries: 69 }] },
    },
  };
  await page.route('**/api/v1/**', async route => {
    const data = replies[new URL(route.request().url()).pathname];
    await route.fulfill(data ? { json: { data } } : { status: 404, json: { error: { code: 'NOT_FOUND', message: '' } } });
  });
  await page.goto('/account/grades');
  await page.getByRole('button', { name: 'Salvar visão geral em PDF' }).click();
  await page.emulateMedia({ media: 'print', colorScheme: 'dark' });
  const sheet = page.locator('.lp-overview-print');
  await expect(sheet.locator('> thead .lp-overview-notice')).toHaveText(notice);
  await expect(sheet).toContainText(/Média provisória\s*7,1234/);
  await expect(sheet).toContainText('Avaliação 69');
  await expect(sheet).not.toContainText('Avaliação 70');
  await expect(sheet).not.toContainText(email);
  expect(await sheet.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
  const pdf = await page.pdf({ path: `artifacts/overview-account-${testInfo.project.name}.pdf`, format: 'A4', preferCSSPageSize: true });
  expect((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) ?? []).length).toBeGreaterThan(1);
  // The session lock still removes every grade, including an open print sheet.
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
  await expect(sheet).toHaveCount(0);
  await expect(page.getByText('Confirmando a sessão antes de mostrar dados protegidos…')).toBeAttached();
});

test('account overview reads every active subject and prints nothing when one fails', async ({ page }, testInfo) => {
  await stubPrint(page);
  const names = ['Matemática', 'Português', 'História'];
  let broken = false;
  await page.route('**/api/v1/**', async route => {
    const url = new URL(route.request().url());
    const index = names.findIndex((_, n) => uuid(20 + n) === url.searchParams.get('subjectId'));
    const reply = (data: unknown) => route.fulfill({ json: { data } });
    if (url.pathname === '/api/v1/auth/me') return reply({ user: { id: uuid(1), email }, csrfToken: 'x'.repeat(43) });
    if (url.pathname === '/api/v1/grades/catalog') return reply({
      subjects: [...names.map((name, n) => ({ id: uuid(20 + n), name, archived: false })), { id: uuid(30), name: 'Arquivada', archived: true }],
      periods: [{ id: uuid(3), name: '2º período', archived: false, starts_on: '2026-08-01', ends_on: '2026-12-01' }] });
    if (url.pathname !== '/api/v1/grades' || (broken && index === 1)) return route.fulfill({ status: 500, json: { error: { code: 'X', message: '' } } });
    const average = 6 + index;
    if (index === 2) return reply({ profiles: [], entries: [], portalOriginalCalculation: null, conflictedGradeIds: [], profileConflict: false, calculation: null });
    return reply({
      profiles: [{ id: uuid(4), subject_id: uuid(20 + index), period_id: uuid(3), based_on: null, origin: 'manual', external_version: null, created_at: '2026-08-01T00:00:00Z',
        rules: { mode: 'categories', scale: { min: 0, max: 10 }, rounding: { places: 2, method: 'half-away-from-zero' }, allowProvisional: true,
          missingWeight: 'equal', categories: [{ id: uuid(5), name: 'Provas', percent: 100 }] } }],
      entries: [1, 2, 3].map(n => ({ id: uuid(100 + index * 10 + n), subject_id: uuid(20 + index), period_id: uuid(3), label: `Prova ${n} de ${names[index]}`,
        value: average, scale_min: 0, scale_max: 10, weight: null, recorded_on: '2026-09-01', source: 'manual', grading_profile_id: uuid(4), category_id: uuid(5),
        grade_kind: 'assessment', fixture_external_id: null, fixture_version: null, personal_value: null, personal_weight: null, personal_basis_version: null })),
      portalOriginalCalculation: null, conflictedGradeIds: [], profileConflict: false,
      calculation: { profileId: uuid(4), origin: 'personal', state: 'complete', average, includedWeightPercent: 100, problems: [],
        parts: [{ id: uuid(5), name: 'Provas', percent: 100, mean: average, contribution: average, graded: 3, pending: 0, entries: 3 }] },
    });
  });
  await page.goto('/account/grades');
  const button = page.getByRole('button', { name: 'Salvar visão geral em PDF' });
  await button.click();
  await page.emulateMedia({ media: 'print' });
  const sheet = page.locator('.lp-overview-print');
  await expect(sheet.locator('.lp-overview-summary tbody tr')).toHaveText([/^Matemática.*6$/, /^Português.*7$/, /^História.*Sem notas—$/]);
  await expect(sheet).not.toContainText('Arquivada');
  await expect(sheet).not.toContainText(email);
  await page.pdf({ path: `artifacts/overview-all-${testInfo.project.name}.pdf`, format: 'A4', preferCSSPageSize: true });
  await page.emulateMedia({ media: null });
  await finishPrint(page);
  broken = true;
  await button.click();
  await expect(page.getByText('O PDF não foi criado.')).toBeVisible();
  await expect(sheet).toHaveCount(0);
});
