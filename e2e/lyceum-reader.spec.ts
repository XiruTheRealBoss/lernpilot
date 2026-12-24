import { createServer } from 'node:http';
import { expect, test } from '@playwright/test';
import { translateLyceumReport } from '../server/grading/lyceum-format.ts';
import { isReadable, localReadingOptions, LYCEUM_PORTAL, watchLyceum } from '../server/grading/lyceum-reader.ts';
import { fictionalReport } from '../tests/fixtures/lyceum-report.ts';

// An invented portal on this computer. The real one is never contacted by tests.
test('reads only the report card from a window the student controls', async ({ browser }, info) => {
  test.skip(info.project.name !== 'desktop', 'One browser is enough.');
  const requests: string[] = [];
  const report = fictionalReport();
  const server = createServer((req, res) => {
    requests.push(`${req.method} ${req.url}`);
    const json = (body: unknown) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(body)); };
    if (req.url === '/aluno/auth') return json({ secret: 'SEGREDO', provas: [] });
    if (req.url === '/aluno/apix/pessoas/1/alunos/2/avisos') return json([{ titulo: 'AVISO PRIVADO' }]);
    if (req.url === '/aluno/apix/pessoas/1/alunos/2/boletim') return json(report.boletim);
    if (req.url?.includes('/provasBoletim')) return json({ content: report.provas![0].items });
    if (req.url !== '/aluno/') { res.statusCode = 404; return res.end(); }
    res.setHeader('Content-Type', 'text/html');
    // The fake student signs in and opens the report card.
    res.end(`<script>(async () => {
      await fetch('auth', { method: 'POST', body: 'password=SEGREDO' });
      for (const path of ['pessoas/1/alunos/2/avisos', 'pessoas/1/alunos/2/boletim',
        'api/rest/Prova/aluno/2/disciplina/MAT-01/turma/3/ano/2027/periodo/1/provasBoletim?page=0']) await (await fetch('apix/' + path)).text();
    })()</script>`);
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const portal = `http://127.0.0.1:${(server.address() as { port: number }).port}/aluno/`;
    // Then the fake student closes the window.
    let reads = 0;
    const closeWindow = () => { if (++reads === 2) void browser.contexts().slice(-1)[0].pages()[0].close(); };
    const capture = await watchLyceum(browser, portal, closeWindow, 15_000);
    expect(JSON.stringify(capture)).not.toMatch(/SEGREDO|AVISO PRIVADO/);
    expect(JSON.stringify(capture.structure())).not.toMatch(/6,5|MATEM|DOCENTE/);
    expect([...capture.paths]).toEqual(['apix/pessoas/#/alunos/#/avisos', 'apix/pessoas/#/alunos/#/boletim',
      'apix/api/rest/Prova/aluno/#/disciplina/#/turma/#/ano/#/periodo/#/provasBoletim']);
    const { batch } = translateLyceumReport(capture.report()!, localReadingOptions(2027, new Date('2027-07-01T12:00:00Z')));
    expect(batch.connection).toBe('lyceum-local');
    expect(batch.grades.map(grade => [grade.externalId, grade.value, grade.recordedOn])).toEqual([
      ['MAT-01:P1_1', 6.5, '2027-03-17'], ['MAT-01:D1_1', 9, '2027-06-30'],
      ['MAT-01:media:1', 7.75, '2027-06-30'], ['POR-01:P1_1', 8.25, '2027-06-30']]);
    // Nothing beyond what the page itself asked for.
    expect(requests.filter(request => !request.includes('favicon'))).toHaveLength(5);
  } finally { server.closeAllConnections(); server.close(); }
});

test('opens only the lists of tests after the sign-in and closes the window itself', async ({ browser }, info) => {
  test.skip(info.project.name !== 'desktop', 'One browser is enough.');
  const requests: string[] = [];
  const report = fictionalReport();
  const server = createServer((req, res) => {
    requests.push(`${req.method} ${req.url}`);
    const json = (body: unknown) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(body)); };
    if (req.url === '/aluno/apix/pessoas/1/alunos/2/boletim') return json(report.boletim);
    if (req.url?.includes('/provasBoletim')) return json({ content: report.provas![0].items });
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    // The report card loads two seconds later, as if the student had just signed in.
    res.end(`<a href="#" onclick="menu.hidden = false; return false">Boletim</a><a href="#" onclick="fetch('sair')">Sair</a>
      <div id="menu" hidden>
        <button onclick="fetch('apix/enviar', { method: 'POST' })">Responder avaliação institucional</button>
        <button title="Avaliações" onclick="fetch('apix/api/rest/Prova/aluno/2/disciplina/MAT-01/turma/3/ano/2027/periodo/1/provasBoletim'); modal.hidden = false">+</button>
        <button title="Avaliações" onclick="fetch('apix/api/rest/Prova/aluno/2/disciplina/POR-01/turma/3/ano/2027/periodo/1/provasBoletim'); modal.hidden = false">+</button>
      </div>
      <div id="modal" hidden style="position:fixed;inset:0;background:#fff"><button onclick="modal.hidden = true">Fechar</button></div>
      <script>setTimeout(() => fetch('apix/pessoas/1/alunos/2/boletim'), 2000)</script>`);
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const portal = `http://127.0.0.1:${(server.address() as { port: number }).port}/aluno/`;
    const capture = await watchLyceum(browser, portal, undefined, 28_000, true);
    expect([capture.opened, capture.evaluatedSubjects]).toEqual([2, 2]);
    expect(requests.some(request => /POST|sair/.test(request))).toBe(false);
  } finally { server.closeAllConnections(); server.close(); }
});

test('ignores other hosts, sign-in and other portal data', () => {
  const path = 'apix/pessoas/1/alunos/2/';
  expect(isReadable(LYCEUM_PORTAL, 'GET', LYCEUM_PORTAL + path + 'boletim')).toBe(true);
  expect(isReadable(LYCEUM_PORTAL, 'POST', LYCEUM_PORTAL + path + 'boletim')).toBe(false);
  for (const address of [LYCEUM_PORTAL + 'auth', LYCEUM_PORTAL + path + 'avisos', `https://example.test/aluno/${path}boletim`]) {
    expect(isReadable(LYCEUM_PORTAL, 'GET', address)).toBe(false);
  }
});
