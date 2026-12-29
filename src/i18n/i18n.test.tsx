import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { collect, problems } from '../../scripts/i18n-keys.mjs';
import { language, loadLanguage, locale, t, tx } from '.';

vi.mock('./en.json', () => ({ default: { 'Faltam {n} dias': '{n} days left', 'Leia a {link}.': 'Read the {link}.' } }));
afterEach(async () => { localStorage.clear(); await loadLanguage('pt-BR'); });

describe('idiomas', () => {
  it('usa o português como texto e como reserva', async () => {
    expect(t('Faltam {n} dias', { n: 3 })).toBe('Faltam 3 dias');
    await loadLanguage('en');
    expect(t('Texto sem tradução')).toBe('Texto sem tradução');
  });

  it('traduz, preenche valores e muda o idioma da página', async () => {
    await loadLanguage('en');
    expect(t('Faltam {n} dias', { n: 3 })).toBe('3 days left');
    expect(renderToStaticMarkup(<>{tx('Leia a {link}.', { link: <a href="/x">page</a> })}</>)).toBe('Read the <a href="/x">page</a>.');
    expect([language(), locale(), document.documentElement.lang]).toEqual(['en', 'en-GB', 'en']);
  });

  it('ignora um idioma guardado que não existe', async () => {
    localStorage.setItem('lernpilot:idioma', 'xx');
    await loadLanguage();
    expect(language()).toBe('pt-BR');
  });

  it('tem todos os textos nos três idiomas', () => expect(problems()).toEqual([]));
  it('só usa t() sem texto fixo nas mensagens da API', () => expect(collect().dynamic.filter((use) => !/\.message\)/.test(use))).toEqual([]));
});
