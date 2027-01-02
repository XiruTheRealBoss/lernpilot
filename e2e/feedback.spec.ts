import { expect, test } from '@playwright/test';
import { feedbackInput } from '../src/shared/contracts/feedback';

test('a message with a screenshot reaches the team without what the photo knows', async ({ page }) => {
  const sent: string[] = [];
  const replies: Record<string, unknown> = {
    '/api/v1/auth/me': { user: { id: '00000000-0000-4000-8000-000000000001', email: 'ficticio@example.test' }, csrfToken: 'x'.repeat(43) },
    '/api/v1/tasks': { tasks: [] },
  };
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/v1/feedback') { sent.push(route.request().postData()!); await route.fulfill({ status: 201, json: { data: { received: true } } }); return; }
    await route.fulfill(replies[path] ? { json: { data: replies[path] } } : { status: 404, json: { error: { code: 'NOT_FOUND', message: '' } } });
  });
  await page.goto('/account');
  const button = page.getByRole('button', { name: 'Falar com a equipe' });
  await button.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAccessibleName('Falar com a equipe');
  await expect(dialog.getByLabel('Conte em poucas palavras')).toBeFocused();
  await page.keyboard.type('A lista não abre.');

  // A large, noisy photo with a place written into it
  const photo = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas'); canvas.width = 3000; canvas.height = 2000;
    const context = canvas.getContext('2d')!; const pixels = context.createImageData(3000, 2000);
    for (let n = 0; n < pixels.data.length; n++) pixels.data[n] = n % 4 === 3 ? 255 : (n * 7919) % 251;
    context.putImageData(pixels, 0, 0);
    return canvas.toDataURL('image/jpeg', 0.9).split(',')[1];
  }), 'base64');
  const note = Buffer.from('Exif\0\0GPS-SEGREDO');
  const marked = Buffer.concat([photo.subarray(0, 2), Buffer.from([0xff, 0xe1, 0, note.length + 2]), note, photo.subarray(2)]);
  await dialog.getByLabel('Imagem da tela (opcional)').setInputFiles({ name: 'foto.jpg', mimeType: 'image/jpeg', buffer: marked });
  await expect(dialog.getByAltText('Imagem escolhida')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await dialog.getByRole('button', { name: 'Enviar' }).click();
  await expect(dialog.getByText('Obrigado! A equipe vai ler.')).toBeVisible();
  const message = feedbackInput.parse(JSON.parse(sent[0]));
  expect(message).toMatchObject({ kind: 'problem', page: 'tasks', text: 'A lista não abre.' });
  expect(Buffer.from(message.image!, 'base64').toString('latin1')).not.toMatch(/Exif|SEGREDO/);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(button).toBeFocused();
});

test('choosing a picture hides the page on a phone: text and picture are still there afterwards', async ({ page }) => {
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname;
    const replies: Record<string, unknown> = {
      '/api/v1/auth/me': { user: { id: '00000000-0000-4000-8000-000000000001', email: 'ficticio@example.test' }, csrfToken: 'x'.repeat(43) },
      '/api/v1/tasks': { tasks: [] },
    };
    return route.fulfill(replies[path] ? { json: { data: replies[path] } } : { status: 404, json: { error: { code: 'NOT_FOUND', message: '' } } });
  });
  const show = (state: 'hidden' | 'visible') => page.evaluate(value => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => value });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);
  await page.goto('/account');
  await page.getByRole('button', { name: 'Falar com a equipe' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Conte em poucas palavras').fill('A lista não abre.');
  const picking = page.waitForEvent('filechooser');
  await dialog.getByLabel('Imagem da tela (opcional)').click();
  const chooser = await picking;
  await show('hidden');
  await expect(page.getByText('A lista não abre.')).toHaveCount(0); // nothing private stays in a hidden page
  const pixel = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  await chooser.setFiles({ name: 'foto.png', mimeType: 'image/png', buffer: Buffer.from(pixel, 'base64') });
  await show('visible');
  await expect(dialog.getByLabel('Conte em poucas palavras')).toHaveValue('A lista não abre.');
  await expect(dialog.getByAltText('Imagem escolhida')).toBeVisible();
});
