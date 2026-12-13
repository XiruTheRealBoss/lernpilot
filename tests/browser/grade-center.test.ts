import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium, expect } from '@playwright/test';
import { createTestAccount, deleteTestAccount, localDatabaseConfig, verifyFixtureRemoval, type TestAccount } from '../database/local-fixtures.ts';

const frontend = process.env.LERNPILOT_BROWSER_ORIGIN ?? 'http://127.0.0.1:5174';
if (!/^http:\/\/127\.0\.0\.1:\d{4,5}$/.test(frontend)) throw new Error('Expected local test origin.');

for (const [label, viewport] of [['desktop', { width: 1280, height: 900 }], ['mobile', { width: 390, height: 844 }]] as const) {
  test(`NC1 authenticated grade management: ${label}`, { timeout: 100_000 }, async () => {
    const config = localDatabaseConfig();
    const browser = await chromium.launch({ channel: 'msedge', headless: true });
    const accounts: TestAccount[] = [];
    let step = 'fixture setup';
    try {
      const a = await createTestAccount(config, `nc1-${label}-a`); accounts.push(a);
      const b = await createTestAccount(config, `nc1-${label}-b`); accounts.push(b);
      const context = await browser.newContext({ viewport, isMobile: label === 'mobile', hasTouch: label === 'mobile' });
      const outside: string[] = [];
      await context.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin !== frontend) { outside.push(url.origin); await route.abort(); }
        else await route.continue();
      });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.name));
      const button = (name: string) => page.getByRole('button', { name, exact: true });
      const login = async (account: TestAccount) => {
        await page.locator('#account-email').fill(account.email);
        await page.locator('#account-password').fill(account.password);
        const done = page.waitForResponse(response => new URL(response.url()).pathname === '/api/v1/auth/login');
        await button('Entrar').click();
        const status = (await done).status();
        if (status !== 200) { step += ` (HTTP ${status})`; assert.equal(status, 200); }
        await expect(page.getByRole('heading', { name: 'Minhas notas' })).toBeVisible();
      };
      const logout = async () => {
        const done = page.waitForResponse(response => new URL(response.url()).pathname === '/api/v1/auth/logout');
        await button('Sair').click();
        assert.equal((await done).status(), 200);
        await expect(page.getByRole('region', { name: 'Autenticação de teste' })).toBeVisible();
      };
      const subject = 'Matemática fictícia';
      const gradeTitle = 'Avaliação pendente fictícia';
      const changedTitle = 'Avaliação corrigida fictícia';
      step = 'login';
      await page.goto(frontend + '/account/grades');
      await login(a);
      await expect(page.getByText('Crie ou selecione uma disciplina e um período para começar.')).toBeVisible();

      step = 'catalog subject input';
      await page.getByRole('textbox', { name: 'Nova disciplina', exact: true }).fill(subject);
      step = 'catalog subject submit';
      await button('Criar disciplina').click();
      await expect(page.getByRole('option', { name: subject, exact: true })).toHaveCount(1);
      step = 'catalog period';
      await page.getByRole('textbox', { name: 'Novo período', exact: true }).fill('Período de teste');
      await page.getByLabel('Início do novo período').fill('2026-01-01');
      await page.getByLabel('Fim do novo período').fill('2026-06-30');
      await button('Criar período').click();
      const profile = page.getByRole('form', { name: 'Perfil de avaliação' });
      await expect(profile).toBeVisible();
      const mode = profile.getByRole('combobox').filter({ has: page.locator('option[value="direct"]') });

      step = 'direct mode ignores inactive category fields';
      await page.getByLabel('Mínimo da escala', { exact: true }).fill('0');
      await page.getByLabel('Máximo da escala', { exact: true }).fill('10');
      await page.getByLabel('Quando faltar peso individual').selectOption('equal');
      await button('Adicionar categoria').click();
      await page.getByLabel('Nome da categoria 1', { exact: true }).fill('Categoria desativada');
      await page.getByLabel('Peso da categoria 1 (%)', { exact: true }).fill('101');
      await mode.selectOption('direct');
      await button('Salvar perfil').click();
      const result = page.getByRole('region', { name: 'Resultado da média' });
      await expect(result.getByText(/Pesos diretos/)).toBeVisible();
      await expect(mode).toHaveValue('direct');

      step = 'profile and invalid weights';
      await mode.selectOption('categories');
      await button('Adicionar categoria').click();
      await page.getByLabel('Nome da categoria 1', { exact: true }).fill('Provas');
      await page.getByLabel('Peso da categoria 1 (%)', { exact: true }).fill('55');
      await button('Adicionar categoria').click();
      await page.getByLabel('Nome da categoria 2', { exact: true }).fill('Testes');
      await page.getByLabel('Peso da categoria 2 (%)', { exact: true }).fill('40');
      await button('Salvar perfil').click();
      await expect(result.getByText('Os pesos das categorias devem somar 100%.')).toBeVisible();
      await page.getByLabel('Peso da categoria 1 (%)', { exact: true }).fill('60');
      await button('Salvar perfil').click();
      await expect(result.getByText('Os pesos das categorias devem somar 100%.')).toHaveCount(0);
      await expect(page.getByLabel('Peso da categoria 1 (%)', { exact: true })).toHaveValue('60');
      const add = async (title: string, category: string, value: string, weight?: string) => {
        const form = page.getByRole('form', { name: 'Nova avaliação' });
        await form.getByLabel('Nome da avaliação (opcional)').fill(title);
        await form.getByLabel('Data da avaliação').fill('2026-02-01');
        await form.getByLabel('Categoria da avaliação').selectOption({ label: category });
        await form.getByLabel('Nota (em branco se pendente)').fill(value);
        if (weight) await form.getByLabel('Peso individual').fill(weight);
        await button('Adicionar avaliação').click();
        await expect(page.getByText(title, { exact: true })).toBeVisible();
      };
      step = 'grades and recalculation';
      await add(gradeTitle, 'Provas', '');
      await expect(page.getByText('Nota: Pendente · peso individual: —')).toBeVisible();
      await add('Prova ponderada fictícia', 'Provas', '8', '3');
      await add('Teste fictício', 'Testes', '10');
      await expect(result.getByText('Média indisponível')).toBeVisible();
      step = 'target saved in the account';
      const target = result.getByRole('textbox', { name: 'Meta' });
      await target.fill('7');
      // 0,6·(24 + x)/4 + 4 = 7 is already reached with zero; 0,6·(24 + x)/4 + 4 = 8 needs 2,7.
      await expect(result.getByText('Meta já garantida')).toBeVisible();
      await target.fill('8');
      await expect(result.getByText('Precisa de 2,7')).toBeVisible();
      const targetSaved = page.waitForResponse(response => new URL(response.url()).pathname === '/api/v1/grades/target' && response.request().method() === 'POST');
      await target.press('Enter');
      assert.equal((await targetSaved).status(), 200);
      await page.reload();
      await expect(result.getByRole('textbox', { name: 'Meta' })).toHaveValue('8');
      await expect(result.getByText('Precisa de 2,7')).toBeVisible();
      step = 'grade correction';
      await button('Editar ' + gradeTitle).click();
      const form = page.getByRole('form', { name: 'Editar avaliação' });
      await form.getByLabel('Nome da avaliação (opcional)').fill(changedTitle);
      await form.getByLabel('Data da avaliação').fill('2026-02-02');
      await form.getByLabel('Nota (em branco se pendente)').fill('0');
      await button('Salvar avaliação').click();
      await expect(page.getByText('Nota: 0 · peso individual: —')).toBeVisible();
      await expect(result.getByText('Média calculada: 7,6')).toBeVisible();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);

      step = 'session logout A'; await logout();
      step = 'session login B'; await login(b);
      step = 'catalog account isolation';
      await expect(page.getByText('Crie ou selecione uma disciplina e um período para começar.')).toBeVisible();
      await expect(page.getByRole('option', { name: subject, exact: true })).toHaveCount(0);
      step = 'session logout B'; await logout();
      step = 'session login A again'; await login(a);
      step = 'grade persistence after login';
      await expect(result.getByText('Média calculada: 7,6')).toBeVisible();
      step = 'archive, restore and delete';
      await page.getByText('Editar ou arquivar seleção', { exact: true }).click();
      await button('Arquivar disciplina').click();
      await expect(page.getByText('Seleção arquivada. Restaure a disciplina ou o período para editar.')).toBeVisible();
      await expect(page.getByText(changedTitle, { exact: true })).toBeVisible();
      await page.getByText('Editar ou arquivar seleção', { exact: true }).click();
      await button('Restaurar disciplina').click();
      await button('Excluir ' + changedTitle).click();
      await button('Confirmar exclusão').click();
      await expect(result.getByText('Média calculada: 8,8')).toBeVisible();
      await expect(page.getByText(changedTitle, { exact: true })).toHaveCount(0);

      step = 'offline separation';
      const apiCalls: string[] = [];
      page.on('request', request => {
        const url = new URL(request.url());
        if (url.pathname.startsWith('/api/')) apiCalls.push(url.pathname);
      });
      await page.goto(frontend + '/notas');
      await expect(page.getByRole('heading', { name: 'Notas · demonstração isolada' })).toBeVisible();
      await expect(page.getByText(subject, { exact: true })).toHaveCount(0);
      await page.goto(frontend + '/notas.html');
      await expect(page.getByRole('heading', { name: 'Login do Lyceum desativado' })).toBeVisible();
      await expect(page.getByRole('textbox')).toHaveCount(0);
      assert.deepEqual(apiCalls, []);
      assert.deepEqual(outside, []);
      assert.deepEqual(errors, []);
    } catch (failure) {
      const detail = !/login|session/.test(step) && failure instanceof Error ? failure.message.split('\n').slice(0, 7).join('\n') : '';
      // Raw locator errors can include authentication form input.
      // eslint-disable-next-line preserve-caught-error
      throw new Error(`NC1 ${label} browser verification failed during ${step}. ${detail}`);
    } finally {
      await browser.close();
      for (const account of accounts) {
        await deleteTestAccount(config, account);
        await verifyFixtureRemoval(config, account.id);
      }
    }
  });
}
