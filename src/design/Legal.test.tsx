import { createHash } from 'node:crypto';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { language, loadLanguage } from '../i18n';
import { TermsText } from '../modules/account/AccountAuthView';
import { ACCOUNT_TERMS } from '../shared/contracts/core';
import { Legal, LEGAL } from './Legal';

afterEach(async () => { cleanup(); localStorage.clear(); await loadLanguage('pt-BR'); });

/** What each version said. Never change a line that was on main: give the text a new version instead. */
const VERSIONS: Record<string, string> = {
  '2027-01-03': '1a01b1716df8fcc1',
  '2027-01-04': 'bc3bc6e9a8100167',
};
const fingerprint = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 16);

describe('Rechtstexte', () => {
  it('verlangen bei jeder Änderung eine neue Version, und damit eine neue Zustimmung', () => {
    const { container } = render(<TermsText />);
    const text = JSON.stringify([LEGAL.terms(), LEGAL.privacy(), container.textContent]);
    expect(fingerprint(text), 'Der Text hat sich geändert: neue Version in ACCOUNT_TERMS und private.account_terms() (neue Migration) setzen und hier eintragen.').toBe(VERSIONS[ACCOUNT_TERMS]);
  });

  it.each([['pt-BR', '4 de janeiro de 2027'], ['en', '4 January 2027'], ['de', '4. Januar 2027'], ['es', '4 de enero de 2027']] as const)('zeigen Version und Datum auf %s, ganz übersetzt', async (next, date) => {
    await loadLanguage('pt-BR');
    const portuguese = JSON.stringify([LEGAL.terms(), LEGAL.privacy()]);
    await loadLanguage(next);
    expect(language()).toBe(next);
    for (const kind of ['terms', 'privacy'] as const) {
      const page = LEGAL[kind]();
      render(<Legal kind={kind} />);
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(page.title);
      expect(screen.getByText(date).closest('p')).toHaveTextContent(ACCOUNT_TERMS);
      expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(page.sections.length + 1);
      expect(within(screen.getByRole('main')).getByRole('link', { name: page.other.label })).toHaveAttribute('href', page.other.href);
      if (next !== 'pt-BR') for (const line of page.sections.flatMap(section => [...section.text ?? [], ...section.list ?? []])) expect(portuguese).not.toContain(line);
      cleanup();
    }
  });
});
