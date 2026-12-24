import { createServer } from 'node:http';
import { expect, test } from '@playwright/test';
import { translateLyceumReport } from '../server/grading/lyceum-format.ts';
import { isReadable, localReadingOptions, LYCEUM_PORTAL, watchLyceum, type WatchState } from '../server/grading/lyceum-reader.ts';
import { inventedPortal } from '../tests/fixtures/lyceum-portal.ts';

test.skip(({ isMobile }) => isMobile, 'One browser is enough.');

/** An invented portal on this computer. The real one is never contacted by tests. */
async function withPortal(menu: string, route: string, run: (portal: string, requests: string[]) => Promise<void>) {
  const requests: string[] = [];
  const server = createServer(inventedPortal(requests, menu, route));
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try { await run(`http://127.0.0.1:${(server.address() as { port: number }).port}/aluno/`, requests); }
  finally { server.closeAllConnections(); server.close(); }
}

test('opens the report card after the sign-in, reads only that and closes the window', async ({ browser }) => {
  await withPortal('Boletim', '/boletim/notas', async (portal, requests) => {
    const states: WatchState[] = [];
    const capture = await watchLyceum(browser, { portal, onState: state => states.push(state) });
    expect(states).toEqual(['waiting', 'reading']);
    // Typing the password is not counted: the sign-in page also loads data.
    expect(capture.seconds).toBeLessThan(5);
    expect(JSON.stringify(capture)).not.toMatch(/SEGREDO|AVISO PRIVADO/);
    expect(JSON.stringify(capture.structure())).not.toMatch(/6,5|MATEM|DOCENTE/);
    expect([...capture.paths]).toEqual(['apix/comum/recurso', 'apix/pessoas/#/alunos/#/avisos', 'apix/pessoas/#/alunos/#/boletim']);
    const { batch } = translateLyceumReport(capture.report()!, localReadingOptions(2027, new Date('2027-07-01T12:00:00Z')));
    expect(batch.connection).toBe('lyceum-local');
    expect(batch.grades.map(grade => [grade.externalId, grade.value])).toEqual([
      ['MAT-01:P1_1', 6.5], ['MAT-01:D1_1', 9], ['MAT-01:media:1', 7.75], ['POR-01:P1_1', 8.25]]);
    expect(requests.filter(request => /provasBoletim|enviar|sair/.test(request))).toEqual([]);
  });
});

test('uses the menu when the address of the report card is different', async ({ browser }) => {
  await withPortal('Boletim', '/outra', async portal => {
    expect((await watchLyceum(browser, { portal })).report()).not.toBeNull();
  });
});

test('opens the lists of tests only when the dates are wanted', async ({ browser }) => {
  await withPortal('Boletim', '/boletim/notas', async (portal, requests) => {
    const capture = await watchLyceum(browser, { portal, dates: true });
    expect([capture.opened, capture.evaluatedSubjects]).toEqual([2, 2]);
    const { batch } = translateLyceumReport(capture.report()!, localReadingOptions(2027, new Date()));
    expect(batch.grades[0].recordedOn).toBe('2027-03-17');
    expect(requests.filter(request => /enviar|sair/.test(request))).toEqual([]);
  });
});

test('asks for help instead of waiting forever, and ends when nothing comes', async ({ browser }) => {
  await withPortal('Vida escolar', '/outra', async portal => {
    const states: WatchState[] = [];
    const capture = await watchLyceum(browser, { portal, onState: state => states.push(state), helpAfter: 1000, readTime: 4000 });
    expect(states).toEqual(['waiting', 'reading', 'help']);
    expect(capture.report()).toBeNull();
  });
});

test('ignores other hosts, sign-in and other portal data', () => {
  const path = 'apix/pessoas/1/alunos/2/';
  expect(isReadable(LYCEUM_PORTAL, 'GET', LYCEUM_PORTAL + path + 'boletim')).toBe(true);
  expect(isReadable(LYCEUM_PORTAL, 'POST', LYCEUM_PORTAL + path + 'boletim')).toBe(false);
  for (const address of [LYCEUM_PORTAL + 'auth', LYCEUM_PORTAL + path + 'avisos', `https://example.test/aluno/${path}boletim`]) {
    expect(isReadable(LYCEUM_PORTAL, 'GET', address)).toBe(false);
  }
});
