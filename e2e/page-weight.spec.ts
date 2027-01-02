import { gzipSync } from 'node:zlib';
import { expect, test } from '@playwright/test';

/** Compressed JavaScript before a page can be used, in KB. Raise a limit only for something that every visitor of that page needs. */
const LIMITS = { '/login': 125, '/demo': 110, '/tarefas': 110, '/notas': 175, '/estatisticas': 130 };

for (const [path, limit] of Object.entries(LIMITS)) test(`${path} stays light`, async ({ page }, info) => {
  test.skip(!process.env.E2E_PREVIEW || info.project.name === 'mobile', 'Measured once, on the built app.');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/api/v1/**', route => route.fulfill({ status: 401, json: { error: { code: 'UNAUTHENTICATED', message: '' } } }));
  const scripts: Promise<[string, number]>[] = [];
  page.on('response', response => { const name = new URL(response.url()).pathname; if (name.endsWith('.js')) scripts.push(response.body().then(body => [name, gzipSync(body).length])); });
  await page.goto(path);
  await page.getByRole('heading', { level: 1 }).waitFor();
  await expect(page.locator('.lp-loading')).toHaveCount(0);
  const sizes = await Promise.all(scripts);
  const total = Math.round(sizes.reduce((sum, [, size]) => sum + size, 0) / 1024);
  expect(sizes.map(([name]) => name).filter(name => /three/.test(name)), 'three.js belongs to the 3D scenes alone').toEqual([]);
  expect(total, `${path}: ${total} KB`).toBeLessThanOrEqual(limit);
  console.log(`${path}: ${total} KB of ${limit} KB`);
});
