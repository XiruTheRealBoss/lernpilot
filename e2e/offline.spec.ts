import { expect, test } from '@playwright/test';

// The service worker exists only in the built app.
test.skip(process.env.E2E_PREVIEW !== '1', 'needs the built app');
test.use({ serviceWorkers: 'allow' });

const user = { id: '00000000-0000-4000-8000-000000000001', email: 'ficticio@example.test' };
const at = '2027-01-02T08:00:00Z';
const lesson = { id: '00000000-0000-4000-8000-000000000002', title: 'Redação', description: '', dueAt: null, completedAt: null as string | null,
  subjectId: null, periodId: null, source: 'manual', createdAt: at, updatedAt: at };
const exam = { id: '00000000-0000-4000-8000-000000000003', title: 'Prova de História', scheduledOn: '2090-03-05', subjectId: null, periodId: null, createdAt: at, updatedAt: at };

test('lessons and exams open without internet, a change is sent later, and signing out leaves nothing', async ({ context, page }) => {
  let down = false, signedIn = true;
  const tasks = [lesson];
  await context.route('**/api/v1/**', async route => {
    if (down) return route.abort();
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    const method = route.request().method();
    if (path === '/auth/logout') signedIn = false;
    if (!signedIn && path === '/auth/me') return route.fulfill({ status: 401, json: { error: { code: 'UNAUTHENTICATED', message: '' } } });
    if (method === 'POST' && path === '/tasks') tasks.push({ ...lesson, id: '00000000-0000-4000-8000-000000000004', ...route.request().postDataJSON() });
    const data: Record<string, unknown> = { '/auth/me': { user, csrfToken: 'x'.repeat(43) }, '/tasks': method === 'POST' ? { task: tasks.at(-1) } : { tasks }, '/exams': { exams: [exam] },
      '/grades/catalog': { subjects: [], periods: [] }, '/account/sessions': { sessions: [] }, '/auth/logout': { loggedOut: true } };
    return route.fulfill(data[path] ? { json: { data: data[path] } } : { status: 404, json: { error: { code: 'NOT_FOUND', message: '' } } });
  });
  await page.goto('/account/data');
  await page.getByRole('checkbox', { name: 'Guardar lições e provas neste aparelho' }).check();
  await expect(page.getByText('Pronto. As lições e provas ficam neste aparelho.')).toBeVisible();
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });

  down = true;
  await context.setOffline(true);
  await page.goto('/account/exams');
  await expect(page.getByText('Prova de História')).toBeVisible();
  await page.getByRole('navigation', { name: 'Seções' }).getByRole('link', { name: 'Lições' }).click();
  await expect(page.getByText('Redação')).toBeVisible();
  await page.getByRole('textbox', { name: 'Nova lição' }).fill('Ler capítulo 2');
  await page.getByRole('button', { name: 'Criar lição' }).click();
  await expect(page.getByText('1 mudança espera para ser enviada.')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  down = false;
  await context.setOffline(false);
  await expect(page.getByText('1 mudança feita sem internet foi enviada.')).toBeVisible();
  expect(tasks.map(item => item.title)).toEqual(['Redação', 'Ler capítulo 2']);

  await page.getByRole('button', { name: 'Sair da conta' }).click();
  await expect(page.getByLabel('E-mail de teste')).toBeVisible();
  const left = await page.evaluate(async () => {
    const kept: string[] = [];
    for (const name of await caches.keys()) for (const request of await (await caches.open(name)).keys()) kept.push(new URL(request.url).pathname);
    return { api: kept.filter(path => path.startsWith('/api')), files: kept.length, storage: JSON.stringify(localStorage) };
  });
  expect(left.api).toEqual([]);
  expect(left.files).toBeGreaterThan(10);
  expect(left.storage).not.toContain('Redação');
  down = true;
  await context.setOffline(true);
  await page.goto('/account');
  await expect(page.getByLabel('E-mail de teste')).toBeVisible();
  await expect(page.getByText('Redação')).toHaveCount(0);
});

test('the demo opens without internet', async ({ context, page }) => {
  await page.goto('/demo');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await context.setOffline(true);
  await page.goto('/tarefas');
  await expect(page.getByRole('heading', { level: 1, name: 'Lições' })).toBeVisible();
});

test('the app can be installed', async ({ page, request }) => {
  await page.goto('/account');
  const manifest = await (await request.get((await page.locator('link[rel="manifest"]').getAttribute('href'))!)).json();
  expect(manifest).toMatchObject({ start_url: '/account', display: 'standalone' });
  for (const icon of manifest.icons) expect((await request.get(icon.src)).headers()['content-type']).toBe('image/png');
});

test('an empty signal shows only that something is due, and nothing without the consent of this device', async ({ context, page, baseURL }) => {
  const started = context.waitForEvent('serviceworker');
  await page.goto('/demo');
  const worker = await started;
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  // The small browser of the CI has no notifications, so the worker notes what it would show.
  await worker.evaluate(() => {
    const scope = globalThis as unknown as { shown: unknown[]; registration: { showNotification: unknown } };
    scope.shown = [];
    scope.registration.showNotification = async (title: string, { body }: { body: string }) => { scope.shown.push({ title, body }); };
  });
  const shown = () => worker.evaluate(() => (globalThis as unknown as { shown: unknown[] }).shown);
  const cdp = await context.newCDPSession(page);
  const registration = new Promise<string>(resolve => cdp.on('ServiceWorker.workerRegistrationUpdated', event => { if (event.registrations[0]) resolve(event.registrations[0].registrationId); }));
  await cdp.send('ServiceWorker.enable');
  const registrationId = await registration;
  const signal = () => cdp.send('ServiceWorker.deliverPushMessage', { origin: baseURL!, registrationId, data: '' });
  const reminder = [{ title: 'Lernpilot', body: 'Você tem algo marcado para amanhã.' }];
  await signal(); // this device never asked for reminders
  await page.evaluate(async () => { await (await caches.open('lernpilot-lembretes')).put('/lembrete.json', new Response('{"body":"Você tem algo marcado para amanhã."}')); });
  await signal();
  await expect.poll(shown).toEqual(reminder);
  await page.evaluate(async () => { await caches.delete('lernpilot-lembretes'); });
  await signal();
  await page.waitForTimeout(500);
  expect(await shown()).toEqual(reminder);
});
