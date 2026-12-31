import { expect, test } from '@playwright/test';

test('design entries and direct demo pages stay responsive and offline', async ({ page }, testInfo) => {
  const unwanted = new Set<string>();
  const errors: string[] = [];
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== 'http://127.0.0.1:5178' || url.pathname.startsWith('/api/')) {
      unwanted.add(url.origin + url.pathname);
      await route.abort();
      return;
    }
    await route.continue();
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('unified-test-seeded')) {
      localStorage.setItem('lernpilot_access_token', 'synthetic-expired-token');
      sessionStorage.setItem('unified-test-seeded', '1');
    }
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const landing = page.locator('.lp-design-landing');
  await expect(landing).toBeVisible();
  await expect(landing.locator('.lp-design-books span').first()).toHaveCSS('animation-name', 'none');
  expect(await page.evaluate(() => localStorage.getItem('lernpilot_access_token'))).toBeNull();
  await expect(landing.locator('a[href="/account"], a[href="/login"]').first()).toBeVisible();
  await page.screenshot({ path: `artifacts/unified-design/landing-${testInfo.project.name}.png` });
  await landing.locator('a[href="/demo"]').first().click();
  await expect(page.getByText('Dados inventados: não digite nada real.')).toBeVisible();
  await expect(page.locator('.lp-design-shell')).toBeVisible();
  await page.screenshot({ path: `artifacts/unified-design/dashboard-${testInfo.project.name}.png` });
  await page.goto('/estatisticas?profile=demo-b');
  await expect(page.getByRole('heading', { name: 'Seu semestre em números' })).toBeVisible();
  const toggle = page.getByRole('button', { name: 'Ver tabela' }).first();
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('table').first()).toBeVisible();
  await page.getByRole('button', { name: 'Privacidade', exact: true }).click();
  await expect(page.getByLabel('Perfil de exemplo')).toHaveValue('demo-b');
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Seu semestre em números' })).toBeVisible();
  const mobileMenu = page.getByRole('button', { name: 'Abrir menu', exact: true });
  if (await mobileMenu.isVisible()) {
    await mobileMenu.click();
    await page.keyboard.press('Escape');
    await expect(mobileMenu).toBeFocused();
    await mobileMenu.click();
  }
  await page.getByRole('navigation', { name: 'Seções' }).getByRole('button', { name: 'Provas', exact: true }).click();
  await expect(page).toHaveURL(/\/provas\?profile=demo-b$/);
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Seu semestre em números' })).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await page.screenshot({ path: `artifacts/unified-design/statistics-${testInfo.project.name}.png`, fullPage: true });
  for (const [path, name] of [
    ['/tarefas', 'Painel de estudos de demonstração'],
    ['/provas', 'Próximas provas'],
    ['/notas', 'Notas'],
  ] as const) {
    await page.goto(path + '/');
    await expect(page.getByRole(path === '/tarefas' ? 'region' : 'heading', { name, exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  expect([...unwanted]).toEqual([]);
  expect(errors).toEqual([]);
});

test('demo pages stay readable, ordered and easy to tap in both themes', async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/provas');
  await page.getByRole('button', { name: 'Marcar prova' }).click();
  await page.getByLabel('Matéria', { exact: true }).fill('Biologia');
  await page.getByLabel('Data', { exact: true }).fill('2099-12-10');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  const problems: string[] = [];
  for (const theme of ['light', 'dark']) {
    if (theme === 'dark') await page.getByRole('button', { name: 'Modo escuro', exact: true }).click();
    for (const path of ['/central', '/tarefas', '/provas', '/professores', '/notas', '/estatisticas', '/avisos', '/privacidade']) {
      await page.goto(path);
      await expect(page.locator('html')).toHaveClass(theme === 'dark' ? /dark/ : /^((?!dark).)*$/);
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
      if (path === '/tarefas') await page.getByRole('button', { name: 'Filtrar', exact: true }).click();
      await page.screenshot({ path: `artifacts/unified-design/${theme}${path.replace('/', '-')}-${testInfo.project.name}.png`, fullPage: true });
      await page.locator('main section button[aria-expanded="false"]').evaluateAll((all) => all.forEach((element) => (element as HTMLElement).click()));
      await page.locator('main details').evaluateAll((all) => all.forEach((element) => { (element as HTMLDetailsElement).open = true; }));
      problems.push(...(await page.evaluate(() => {
        const parse = (color: string) => (color.match(/[\d.]+/g) ?? []).map(Number);
        const luminance = (rgb: number[]) => rgb.slice(0, 3).map((value) => value / 255)
          .map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
          .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
        const background = (element: Element | null): number[] => {
          if (!element) return [255, 255, 255];
          const [r, g, b, a = 1] = parse(getComputedStyle(element).backgroundColor);
          if (a === 1) return [r, g, b];
          const under = background(element.parentElement);
          return [r, g, b].map((value, index) => value * a + under[index] * (1 - a));
        };
        const found: string[] = [];
        const shown = (element: Element) => element.checkVisibility() && element.getBoundingClientRect().width > 1;
        for (const element of document.querySelectorAll('.lp-design-shell *')) {
          const text = [...element.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE).map((node) => node.textContent?.trim()).join('');
          if (!text || !shown(element) || element.closest('[aria-hidden="true"], svg, option')) continue;
          const [a, b] = [luminance(parse(getComputedStyle(element).color)), luminance(background(element))].sort((x, y) => y - x);
          const ratio = (a + 0.05) / (b + 0.05);
          if (ratio < 4.5) found.push(`contrast ${ratio.toFixed(2)}: ${text.slice(0, 40)}`);
        }
        let level = 0;
        for (const heading of document.querySelectorAll('main :is(h1, h2, h3, h4)')) {
          if (!shown(heading)) continue;
          const next = Number(heading.tagName[1]);
          if (next > level + 1) found.push(`heading jumps to h${next}: ${heading.textContent}`);
          level = next;
        }
        for (const target of document.querySelectorAll('.lp-design-shell :is(button, select, summary, a[href])')) {
          if (shown(target) && !target.matches('.lp-design-skip') && target.getBoundingClientRect().height < 43.5) {
            found.push(`target ${Math.round(target.getBoundingClientRect().height)}px: ${target.textContent?.slice(0, 40)}`);
          }
        }
        return found;
      })).map((problem) => `${theme} ${path} ${problem}`));
    }
  }
  expect(problems).toEqual([]);
});

test('the menu pill flows to the section just opened, and stays still when motion is reduced', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'the pill only exists on phones');
  await page.goto('/central');
  const moves = async (name: string) => {
    await page.locator('.lp-design-tabbar').getByRole('button', { name, exact: true }).click();
    await expect(page.locator('.lp-design-tabbar [aria-current]')).toHaveText(name);
    return page.evaluate(() => document.querySelector('.lp-design-tabbar [aria-current]')!.getAnimations({ subtree: true })
      .filter((a) => (a.effect as KeyframeEffect).pseudoElement === '::before' && !(a instanceof CSSTransition)).length);
  };
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  expect(await moves('Notas')).toBe(2);
  // glass, with nothing solid behind it, in both themes
  for (const dark of [false, true]) {
    await page.evaluate((on) => document.documentElement.classList.toggle('dark', on), dark);
    expect(await page.locator('.lp-design-tabbar').evaluate((bar) => {
      const [strip, glass] = [bar, bar.firstElementChild!].map((element) => getComputedStyle(element));
      return [strip.backgroundColor, strip.backgroundImage, glass.backdropFilter.startsWith('blur'), /, 0\.\d+\)$/.test(glass.backgroundColor)];
    })).toEqual(['rgba(0, 0, 0, 0)', 'none', true, true]);
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await moves('Provas')).toBe(0);
  await page.evaluate(() => { document.body.style.minHeight = '3000px'; scrollTo(0, 300); });
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0);
  await page.locator('.lp-design-tabbar').getByRole('button', { name: 'Provas', exact: true }).click();
  expect(await page.evaluate(() => scrollY)).toBe(0);
});

test('text at 200% keeps the menu labels apart, the title whole and the route labels as large as the rest', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'text-size-adjust only exists on phones');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const problems: string[] = [];
  for (const language of ['pt-BR', 'de', 'en', 'es']) {
    for (const width of [320, 360]) {
      for (const css of ['', 'html { -webkit-text-size-adjust: 200%; text-size-adjust: 200% }', 'html { font-size: 200% }']) {
        await page.setViewportSize({ width, height: 740 });
        await page.addInitScript((value) => localStorage.setItem('lernpilot:idioma', value), language);
        await page.goto('/central');
        await page.addStyleTag({ content: css || '/**/' });
        await page.locator('h1').waitFor();
        await page.waitForTimeout(150);
        problems.push(...(await page.evaluate((large) => {
          const found: string[] = [];
          const labels = [...document.querySelectorAll('.lp-design-tabbar span')].map((element) => element.getBoundingClientRect());
          labels.forEach((label, i) => { if (label.left < 0 || label.right > innerWidth || (i && label.left - labels[i - 1].right < 7)) found.push(`menu label ${i}`); });
          const title = document.querySelector('h1')!;
          if (title.scrollHeight > title.clientHeight + 4) found.push(`title cut: ${title.textContent}`);
          const count = [...document.querySelectorAll('.lp-design-route .lp-appear > div')].find((element) => /^\d/.test(element.textContent!));
          if (count && (count.getBoundingClientRect().height > 25) !== large) found.push('route labels do not follow the text size');
          if (document.documentElement.scrollWidth > innerWidth) found.push('sideways scroll');
          return found;
        }, css !== '')).map((problem) => `${language} ${width} ${css}: ${problem}`));
      }
    }
  }
  expect(problems).toEqual([]);
});
