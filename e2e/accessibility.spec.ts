import { expect, test, type Page } from '@playwright/test';

/**
 * What a machine can say about accessibility, on every page: names, headings, landmarks, labels, contrast, width at 320 px, the way with
 * the keyboard, and movement. What only people can judge stands in docs/ACCESSIBILITY.md.
 */
const user = { id: '00000000-0000-4000-8000-000000000001', email: 'ficticio@example.test' };
const id = (number: number) => `00000000-0000-4000-9000-${String(number).padStart(12, '0')}`;
const at = '2027-01-02T12:00:00Z';
const subject = { id: id(1), name: 'Matemática', archived: false };
const period = { id: id(2), name: '1º semestre', archived: false, starts_on: '2020-01-01', ends_on: '2099-12-31' };
const task = (number: number, title: string, completedAt: string | null, dueAt: string | null) =>
  ({ id: id(number), title, description: '', dueAt, completedAt, subjectId: null, periodId: null, source: 'manual', createdAt: at, updatedAt: at });
const replies: Record<string, unknown> = {
  'auth/me': { user, csrfToken: 'x'.repeat(43) },
  tasks: { tasks: [task(3, 'Página 10', null, '2026-12-01T12:00:00Z'), task(4, 'Redação', at, null)] },
  exams: { exams: [{ id: id(5), title: 'Prova de Matemática', scheduledOn: '2099-06-01', subjectId: id(1), periodId: null, createdAt: at, updatedAt: at }, { id: id(6), title: 'Prova antiga', scheduledOn: '2026-06-01', subjectId: null, periodId: null, createdAt: at, updatedAt: at }] },
  'grades/catalog': { subjects: [subject], periods: [period] },
  grades: { profiles: [], entries: [], calculation: null, portalOriginalCalculation: null, conflictedGradeIds: [], profileConflict: false },
  'grades/target': { target: 8 },
  'analytics/evidence': { evidence: [] },
  'portal-import': { preview: null },
  'portal-import/connection': { state: 'unavailable' },
  'account/sessions': { sessions: [] },
  'account/guardian': { state: 'none', needed: true, answeredAt: null, linkUntil: null },
  'account/reminders': { publicKey: null },
  [`exams/${id(5)}/plan`]: { sessions: [] },
};
const open = ['/', '/login', '/register', '/forgot-password', '/demo', '/tarefas', '/provas', '/professores', '/notas', '/estatisticas', '/avisos', '/privacidade', '/termos', '/protecao-de-dados', '/guardian'];
const signedIn = ['/account', '/account/exams', '/account/grades', '/account/progress', '/account/import', '/account/data'];

async function visit(page: Page, path: string) {
  await page.route('**/api/v1/**', route => {
    const data = signedIn.includes(path) ? replies[new URL(route.request().url()).pathname.replace('/api/v1/', '')] : undefined;
    return route.fulfill(data ? { json: { data } } : { status: path.startsWith('/account') ? 404 : 401, json: { error: { code: 'UNAUTHENTICATED', message: '' } } });
  });
  await page.goto(path);
  await page.getByRole('heading', { level: 1 }).first().waitFor();
  await expect(page.locator('.lp-loading')).toHaveCount(0);
  await page.evaluate(() => document.querySelectorAll('details').forEach(item => { item.removeAttribute('name'); item.open = true; }));
}

/** Names as the browser gives them to a screen reader. */
async function unnamed(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const { nodes } = await cdp.send('Accessibility.getFullAXTree');
  await cdp.detach();
  const needs = new Set(['button', 'link', 'textbox', 'searchbox', 'combobox', 'checkbox', 'radio', 'switch', 'slider', 'spinbutton', 'tab', 'dialog', 'image', 'img', 'Date', 'region', 'progressbar']);
  return nodes.filter(node => !node.ignored && needs.has(node.role?.value) && !String(node.name?.value ?? '').trim()).map(node => `no name: ${node.role!.value} #${node.backendDOMNodeId}`);
}

const structure = (page: Page) => page.evaluate(() => {
  const found: string[] = [];
  const shown = (element: Element) => element.checkVisibility({ visibilityProperty: true });
  const say = (element: Element) => `${element.tagName.toLowerCase()}.${element.className.toString().split(' ')[0]} "${element.textContent!.trim().slice(0, 30)}"`;
  if (!document.documentElement.lang) found.push('no language');
  if (location.pathname !== '/' && !document.title.endsWith(' - Lernpilot')) found.push('the title does not name the page');
  if ([...document.querySelectorAll('main')].filter(shown).length !== 1) found.push('not one main');
  const headings = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(shown);
  if (headings.filter(item => item.tagName === 'H1').length !== 1) found.push('not one h1');
  headings.forEach((item, index) => { const before = index ? Number(headings[index - 1].tagName[1]) : 0; if (Number(item.tagName[1]) > before + 1) found.push(`heading skips a level: ${say(item)}`); });
  const ids = [...document.querySelectorAll('[id]')].map(item => item.id);
  ids.filter((item, index) => ids.indexOf(item) !== index).forEach(item => found.push(`id twice: ${item}`));
  for (const name of ['aria-labelledby', 'aria-describedby', 'aria-controls']) document.querySelectorAll(`[${name}]`).forEach(item => item.getAttribute(name)!.split(/\s+/).forEach(target => {
    if (!document.getElementById(target) && !(name === 'aria-controls' && item.getAttribute('aria-expanded') === 'false')) found.push(`${name} leads nowhere: ${say(item)}`); }));
  document.querySelectorAll('a[href],button,input,select,textarea,summary').forEach(item => { if (item.closest('[aria-hidden=true]') && shown(item) && (item as HTMLElement).tabIndex >= 0) found.push(`hidden but reachable: ${say(item)}`); });
  document.querySelectorAll('ul,ol').forEach(list => { if ([...list.children].some(child => !['LI', 'SCRIPT', 'TEMPLATE'].includes(child.tagName))) found.push(`list with other things: ${say(list)}`); });
  return found;
});

/** WCAG 2.1 AA: 4.5, or 3 for large text. Text over a picture or a gradient is left to people. */
const contrast = (page: Page) => page.evaluate(() => {
  const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const parse = (color: string) => { canvas.clearRect(0, 0, 1, 1); canvas.fillStyle = color; canvas.fillRect(0, 0, 1, 1); const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data; return [r, g, b, a / 255]; };
  const over = (top: number[], under: number[]) => [0, 1, 2].map(i => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
  const light = (color: number[]) => { const [r, g, b] = color.map(value => { const part = value / 255; return part <= .03928 ? part / 12.92 : ((part + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
  const found = new Set<string>();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const element = node.parentElement!;
    if (!node.textContent!.trim() || ['SCRIPT', 'STYLE', 'NOSCRIPT', 'OPTION'].includes(element.tagName) || !element.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
    if (element.closest('[aria-hidden=true],:disabled,canvas,.sr-only')) continue;
    const layers: number[][] = [];
    let opacity = 1, unknown = false;
    for (let item: Element | null = element; item; item = item.parentElement) {
      const style = getComputedStyle(item);
      opacity *= Number(style.opacity);
      const color = parse(style.backgroundColor);
      if (color[3] > 0) layers.push(color);
      if (color[3] === 1) break;
      if (style.backgroundImage !== 'none' || style.backdropFilter !== 'none' || ['fixed', 'absolute', 'sticky'].includes(style.position)) { unknown = true; break; }
    }
    if (unknown) continue;
    const behind = layers.reverse().reduce((under, top) => over(top, under), [255, 255, 255, 1]);
    const style = getComputedStyle(element);
    const own = parse(element instanceof SVGElement ? style.fill : style.color); own[3] *= opacity;
    const [a, b] = [light(over(own, behind)), light(behind)].sort((x, y) => y - x);
    const size = parseFloat(style.fontSize);
    const large = size >= 24 || size >= 18.66 && Number(style.fontWeight) >= 700;
    const ratio = (a + .05) / (b + .05);
    if (ratio < (large ? 3 : 4.5)) found.add(`contrast ${ratio.toFixed(2)}: "${node.textContent!.trim().slice(0, 30)}"`);
  }
  // controls smaller than a fingertip (WCAG 2.2: 24 px), except links inside a sentence
  document.querySelectorAll<HTMLElement>('a[href],button,input,select,textarea,summary').forEach(item => {
    if (!item.checkVisibility({ visibilityProperty: true }) || getComputedStyle(item).display === 'inline') return;
    const box = (item.closest('label') ?? item).getBoundingClientRect();
    if (box.width > 1 && (box.width < 24 || box.height < 24)) found.add(`too small: "${(item.getAttribute('aria-label') ?? item.textContent ?? '').trim().slice(0, 30)}"`);
  });
  return [...found];
});

/** Every control is reached with Tab, in some order, shows that it has the focus, and lets go of it again. */
async function keyboard(page: Page) {
  const total = await page.evaluate(() => {
    (document.activeElement as HTMLElement)?.blur(); window.scrollTo(0, 0);
    const groups = new Set<string>();
    const dialog = document.querySelector('dialog:modal'); // what lies behind it is out of reach on purpose
    return [...(dialog ?? document).querySelectorAll<HTMLElement>('a[href],button,input,select,textarea,summary,[tabindex]')].filter(item => {
      if (item.tabIndex < 0 || item.matches(':disabled') || !item.checkVisibility({ visibilityProperty: true }) || item.closest('[inert]')) return false;
      if (item instanceof HTMLInputElement && item.type === 'radio') { const group = `${item.form?.id}${item.name}`; if (groups.has(group)) return false; groups.add(group); }
      item.dataset.reach = ''; return true;
    }).length;
  });
  const found = new Set<string>();
  let ends = 0; // Tab starts where the last click was, so it goes around once
  for (let step = 0; step < total * 5 + 10; step++) { // a date field has several stops of its own
    await page.keyboard.press('Tab');
    const problem = await page.evaluate(() => {
      const item = document.activeElement as HTMLElement | null;
      if (!item || item === document.body) return 'end';
      if (item.dataset.reach === undefined) return null;
      const label = `${item.tagName.toLowerCase()} "${(item.getAttribute('aria-label') ?? item.textContent ?? '').trim().slice(0, 30)}"`;
      delete item.dataset.reach;
      const marked = [item, item.parentElement, item.parentElement?.parentElement, item.nextElementSibling].some(element => { if (!element) return false; const style = getComputedStyle(element); return style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2 || /rgb.* 0px 0px 0px [2-9]/.test(style.boxShadow); });
      return marked ? null : `focus not visible: ${label}`;
    });
    if (problem === 'end') { if (++ends === 2) break; continue; }
    if (problem) found.add(problem);
  }
  const missed = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-reach]')].filter(item => item.checkVisibility({ visibilityProperty: true })).map(item => `not reached with Tab: ${item.tagName.toLowerCase()} "${(item.getAttribute('aria-label') ?? item.textContent ?? '').trim().slice(0, 30)}"`));
  return [...found, ...missed];
}

const moving = (page: Page) => page.evaluate(() => document.getAnimations().filter(item => item.playState === 'running' && Number(item.effect?.getComputedTiming().activeDuration) > 250).map(item => `moves: ${(item as CSSAnimation).animationName ?? 'transition'}`));

for (const path of [...open, ...signedIn]) test(`accessible: ${path}`, async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await visit(page, path);
  const problems = [...await unnamed(page), ...await structure(page), ...await contrast(page), ...await moving(page)];
  if (info.project.name === 'desktop') problems.push(...await keyboard(page));
  const dark = page.getByRole('button', { name: 'Modo escuro', exact: true });
  if (await dark.isVisible()) { await dark.click(); await page.waitForTimeout(400); problems.push(...(await contrast(page)).map(item => `dark, ${item}`)); }
  if (info.project.name === 'mobile') {
    await page.setViewportSize({ width: 320, height: 640 });
    if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)) problems.push('wider than 320 px');
  }
  expect(problems).toEqual([]);
});

/** What only shows after a click: forms, messages and open menus. */
const states: [string, string, (page: Page) => Promise<unknown>][] = [
  ['a refused sign-in', '/login', async page => { await page.getByLabel('E-mail de teste').fill('a@example.test'); await page.getByLabel(/^Senha de teste/).fill('fictional-fixture-only'); await page.getByRole('button', { name: 'Entrar' }).click(); await page.getByRole('alert').waitFor(); }],
  ['a new exam', '/account/exams', page => page.getByRole('button', { name: 'Marcar prova' }).click()],
  ['a changed lesson', '/account', page => page.getByRole('button', { name: 'Editar Página 10' }).click()],
  ['the filter of the lessons', '/tarefas', page => page.getByRole('button', { name: 'Filtrar', exact: true }).click()],
  ['the plan for an exam', '/account/exams', page => page.getByRole('button', { name: 'Plano de estudo de Prova de Matemática' }).click()],
  ['a message to the team', '/account', page => page.getByRole('button', { name: 'Falar com a equipe' }).click()],
  ['the first steps of a new account', '/account', async page => {
    await page.route('**/api/v1/grades/catalog', route => route.fulfill({ json: { data: { subjects: [], periods: [] } } }));
    await page.route('**/api/v1/exams', route => route.fulfill({ json: { data: { exams: [] } } }));
    await page.addInitScript(owner => localStorage.setItem('lernpilot:primeiros-passos', `${owner} subjects`), user.id); await page.reload();
    await page.getByRole('region', { name: 'Quais matérias você tem?' }).waitFor();
  }],
  ['the link of a guardian', '/guardian', async page => {
    const view = { account: 'f•••@example.test', state: 'none', answeredAt: null };
    await page.route('**/api/v1/auth/csrf', route => route.fulfill({ json: { data: { csrfToken: 'x'.repeat(43) } } }));
    await page.route('**/api/v1/guardian/view', route => route.fulfill({ json: { data: view } }));
    await page.evaluate(token => { location.hash = `token=${token}`; }, 'g'.repeat(43));
    await page.getByRole('button', { name: 'Autorizar', exact: true }).waitFor();
  }],
  ['a new exam in the demo', '/provas', page => page.getByRole('button', { name: 'Marcar prova' }).click()],
  ['a ticked lesson', '/demo', page => page.getByRole('checkbox').first().click()],
  ['a table instead of a chart', '/estatisticas', page => page.locator('main button[aria-pressed=false]').evaluateAll(all => all.forEach(button => (button as HTMLElement).click()))],
];
for (const [name, path, act] of states) test(`accessible after a click: ${name}`, async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await visit(page, path);
  await act(page);
  const problems = [...await unnamed(page), ...await structure(page), ...await contrast(page)];
  if (info.project.name === 'desktop') problems.push(...await keyboard(page));
  expect(problems).toEqual([]);
});

const focused = (page: Page) => page.evaluate(() => { const item = document.activeElement!; return `${item.tagName} ${(item.getAttribute('aria-label') ?? item.textContent ?? '').trim()}`; });
/** As with the keyboard: the focus stands on the control before it is pressed. */
async function press(page: Page, name: string, key = 'Enter', role: 'button' | 'checkbox' = 'button') {
  await page.keyboard.press('Tab');
  await page.getByRole(role, { name }).first().focus();
  await page.keyboard.press(key);
}

test('the focus never gets lost when what had it disappears', async ({ page }) => {
  page.on('dialog', dialog => dialog.accept());
  await visit(page, '/account');
  await page.route('**/api/v1/tasks/**', route => route.request().method() === 'DELETE' ? route.fulfill({ json: { data: { deleted: true } } }) : route.fulfill({ json: { data: { task: task(3, 'Página 10', at, null) } } }));
  await press(page, 'Editar Página 10');
  await press(page, 'Cancelar');
  await expect.poll(() => focused(page)).toBe('BUTTON Editar Página 10');
  await press(page, 'Página 10', 'Space', 'checkbox');
  await expect(page.getByRole('checkbox', { name: 'Página 10' })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Página 10' })).toBeFocused();
  await press(page, 'Excluir Página 10');
  await expect(page.getByRole('status').filter({ hasText: 'Lição "Página 10" excluída.' })).toBeVisible();
  await expect.poll(() => focused(page)).toBe('H1 Lições');

  await visit(page, '/account/exams');
  await page.route('**/api/v1/exams/**', route => route.fulfill({ json: { data: { deleted: true } } }));
  await press(page, 'Marcar prova');
  await press(page, 'Cancelar');
  await expect.poll(() => focused(page)).toBe('BUTTON Marcar prova');
  await press(page, 'Excluir Prova de Matemática');
  await expect.poll(() => focused(page)).toBe('H2 Próximas provas');
  await page.keyboard.press('Tab'); // and the way goes on from there
  await expect.poll(() => focused(page)).toContain('SUMMARY');
});

test('a click leaves the focus alone', async ({ page }) => {
  await visit(page, '/account/exams');
  await page.getByRole('button', { name: 'Marcar prova' }).click();
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
});

test('the checks above notice mistakes', async ({ page }) => {
  await page.setContent(`<html><title>x</title><main><h1>A</h1><h3>B</h3><button style="outline:none;box-shadow:none"></button><p style="color:#aaa">pale</p>
    <button style="width:10px;height:10px;padding:0">x</button><p id="a"></p><p id="a" aria-describedby="none"></p><ul><p>no item</p></ul><div tabindex="0" style="outline:none">quiet</div></main></html>`);
  const problems = [...await unnamed(page), ...await structure(page), ...await contrast(page), ...await keyboard(page)].join('\n');
  for (const mistake of ['no name: button', 'no language', 'heading skips a level', 'id twice: a', 'aria-describedby leads nowhere', 'list with other things', 'contrast 2.3', 'too small: "x"', 'focus not visible: div "quiet"']) expect(problems).toContain(mistake);
});
