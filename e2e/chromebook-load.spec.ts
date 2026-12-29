import { expect, test } from '@playwright/test';

test('Chromebook fetches local model and reflection when approached and renders in WebGL', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile', 'The laptop section is hidden on phones.');
  await page.addInitScript(() => sessionStorage.setItem('lernpilot:landing-intro', '1'));
  const assets: string[] = [];
  page.on('request', (request) => {
    const resource = new URL(request.url()).pathname;
    if (resource.startsWith('/design-models/chromebook')) assets.push(resource);
  });

  await page.goto('/');
  const scene = page.locator('[data-lp-scene="device"]');
  await expect(scene).toHaveAttribute('data-lp-renderer', 'fallback');
  expect(assets).toEqual([]);

  const reflected = page.waitForResponse((response) =>
    new URL(response.url()).pathname === '/design-models/chromebook-studio.rgb16.bin',
  );
  await scene.evaluate((element) => window.scrollTo(0, element.getBoundingClientRect().top + window.scrollY + 240));
  expect((await reflected).ok()).toBe(true);
  await expect(scene).toHaveAttribute('data-lp-renderer', 'webgl', { timeout: 20_000 });
  const canvas = scene.locator('canvas');
  await expect(canvas).toBeVisible();
  expect(await canvas.evaluate((element: HTMLCanvasElement) => {
    const context = element.getContext('webgl2');
    return context !== null && !context.isContextLost();
  })).toBe(true);
});
