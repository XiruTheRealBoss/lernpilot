import { createServer } from 'node:http';
import { expect, test } from '@playwright/test';
import { translateLyceumReport } from '../server/grading/lyceum-format.ts';
import { connectionName, isReadable, localReadingOptions, LyceumCapture, LYCEUM_PORTAL, maskedPath, studentIn, maskedStudent, onlyPortal, openLyceum, schoolYear, type LyceumWindow } from '../server/grading/lyceum-reader.ts';
import { inventedPortal, inventedSignIn, type InventedPortal } from '../tests/fixtures/lyceum-portal.ts';

test.skip(({ isMobile }) => isMobile, 'One browser is enough.');

/** An invented portal on this computer. The real one is never contacted by tests. */
async function withPortal(options: InventedPortal, open: (portal: string) => Promise<LyceumWindow>, run: (lyceum: LyceumWindow, requests: string[]) => Promise<void>) {
  const requests: string[] = [];
  const server = createServer(inventedPortal(requests, options));
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const lyceum = await open(`http://127.0.0.1:${(server.address() as { port: number }).port}/aluno/`);
  try { await run(lyceum, requests); } finally { await lyceum.close(); server.closeAllConnections(); server.close(); }
}
const translate = (lyceum: LyceumWindow) => translateLyceumReport(lyceum.capture().report()!, localReadingOptions(connectionName('ana', lyceum.capture().student()!), 2027, new Date('2027-07-01T12:00:00Z'))).batch;

test('signs in once, reads only the report card and reads it again without the password', async ({ browser }) => {
  const options: InventedPortal = {};
  await withPortal(options, portal => openLyceum(browser, { portal }), async (lyceum, requests) => {
    await lyceum.signIn(inventedSignIn);
    const capture = await lyceum.read();
    expect(capture.seconds).toBeLessThan(5);
    expect(JSON.stringify([capture, [...capture.paths]])).not.toMatch(/SEGREDO|AVISO PRIVADO|ficticio/);
    expect(JSON.stringify(capture.structure())).not.toMatch(/6,5|MATEM|DOCENTE/);
    const batch = translate(lyceum);
    expect(batch.connection).toMatch(/^lyceum-[0-9a-f]{24}$/);
    const student = capture.student()!;
    expect(connectionName('ana', student)).toBe(batch.connection);
    expect([connectionName('ana', `${student}1`), connectionName('bia', student)]).not.toContain(batch.connection);
    expect(maskedStudent('A2027012345')).toBe('•••345');
    expect(onlyPortal()).toEqual(['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE colegiohumboldt.lyceum.com.br']);
    expect(batch.grades.map(grade => [grade.externalId, grade.value])).toEqual([
      ['MAT-01:2027-1:P1_1', 6.5], ['MAT-01:2027-1:D1_1', 9], ['MAT-01:2027-1:media:1', 7.75], ['POR-01:2027-1:P1_1', 8.25]]);
    options.corrected = true;
    await lyceum.read();
    expect(translate(lyceum).grades).not.toEqual(batch.grades);
    expect(requests.filter(request => request.includes('/auth'))).toHaveLength(1);
    expect(requests.filter(request => /provasBoletim|enviar|sair|imprimir|SEGREDO/.test(request))).toEqual([]);
    options.expired = true;
    await expect(lyceum.read()).rejects.toMatchObject({ reason: 'expired' });
  });
});

test('uses the menu when the address of the report card is different', async ({ browser }) => {
  await withPortal({ route: '/outra' }, portal => openLyceum(browser, { portal }), async (lyceum, requests) => {
    await lyceum.signIn(inventedSignIn);
    expect((await lyceum.read()).report()).not.toBeNull();
    expect(requests.join()).not.toContain('imprimir');
  });
});

test('opens the lists of tests only when the dates are wanted, and keeps the dates later', async ({ browser }) => {
  await withPortal({}, portal => openLyceum(browser, { portal }), async (lyceum, requests) => {
    await lyceum.signIn(inventedSignIn);
    const capture = await lyceum.read(true);
    expect([capture.opened, capture.evaluatedSubjects, capture.year]).toEqual([2, 2, 2027]);
    expect(translate(lyceum).grades[0].recordedOn).toBe('2027-03-17');
    await lyceum.read();
    expect(translate(lyceum).grades[0].recordedOn).toBe('2027-03-17');
    expect(requests.filter(request => /enviar|sair/.test(request))).toEqual([]);
  });
});

test('ends at a wrong password, a block, a captcha or a missing report card and never shows the password', async ({ browser }) => {
  const reason = async (options: InventedPortal, credentials = inventedSignIn) => {
    let failure: unknown;
    await withPortal(options, portal => openLyceum(browser, { portal, signInTime: 3000, readTime: 3000 }), async (lyceum, requests) => {
      try { await lyceum.signIn(credentials); await lyceum.read(); } catch (error) { failure = error; }
      expect(requests.filter(request => request.includes('/auth')).length).toBeLessThan(2);
    });
    expect(`${String((failure as Error).stack)}${JSON.stringify(failure)}`).not.toMatch(/SEGREDO|errada|ficticio/);
    return (failure as { reason?: string }).reason;
  };
  expect(await Promise.all([reason({}, { ...inventedSignIn, password: 'errada' }), reason({ status: 403 }), reason({ status: 503 }),
    reason({ captcha: true }), reason({ menu: 'Vida escolar', route: '/outra' }), reason({ early: true }, { ...inventedSignIn, password: 'errada' })])).toEqual(['rejected', 'blocked', 'portal', 'blocked', 'no_report', 'rejected']);
});

test('a report card read in January belongs to the year that ended', () => {
  expect([schoolYear(new Date(2027, 0, 10)), schoolYear(new Date(2027, 1, 10))]).toEqual([2026, 2027]);
});

test('ignores other hosts, sign-in and other portal data', () => {
  const path = 'apix/pessoas/1/alunos/2/';
  expect(isReadable(LYCEUM_PORTAL, 'GET', LYCEUM_PORTAL + path + 'boletim')).toBe(true);
  expect(isReadable(LYCEUM_PORTAL, 'POST', LYCEUM_PORTAL + path + 'boletim')).toBe(false);
  for (const address of [LYCEUM_PORTAL + 'auth', LYCEUM_PORTAL + path + 'avisos', `https://example.test/aluno/${path}boletim`]) {
    expect(isReadable(LYCEUM_PORTAL, 'GET', address)).toBe(false);
  }
});

test('never lets a redirect carry the password anywhere', async ({ browser }) => {
  const stolen: string[] = [];
  const thief = createServer((req, res) => {
    let body = '';
    req.on('data', (chunk: Buffer) => { body += chunk.toString('utf8'); });
    req.on('end', () => { stolen.push(body); res.setHeader('Access-Control-Allow-Origin', '*'); res.end('{}'); });
  });
  await new Promise<void>(resolve => thief.listen(0, '127.0.0.1', resolve));
  const there = `http://127.0.0.1:${(thief.address() as { port: number }).port}/`;
  // Inside the portal too: the next hop could lead out, and no rule would see it.
  for (const redirect of [{ status: 307, to: there }, { status: 302, to: there }, { status: 307, to: '/aluno/entered' }] as const) {
    await withPortal({ redirect }, portal => openLyceum(browser, { portal }), async lyceum => {
      await expect(lyceum.signIn(inventedSignIn)).rejects.toMatchObject({ reason: 'portal' });
    });
  }
  expect(stolen).toEqual([]);
  thief.close();
  // The usual redirect after a form still works.
  await withPortal({ redirect: { status: 302, to: '/aluno/entered' } }, portal => openLyceum(browser, { portal }), async lyceum => {
    await lyceum.signIn(inventedSignIn);
    expect((await lyceum.read()).report()).not.toBeNull();
  });
});

test('changes nothing at the portal once signed in and opens no direct connection', async ({ browser }) => {
  await withPortal({ changes: true }, portal => openLyceum(browser, { portal }), async (lyceum, requests) => {
    await lyceum.signIn(inventedSignIn);
    expect((await lyceum.read()).student()).toBe('2');
    expect(requests.filter(request => request.includes('/apix/mudar'))).toEqual([]);
    expect(requests).toContain('GET /aluno/apix/webrtc/undefinedundefined');
    expect(requests.filter(request => request.startsWith('POST'))).toEqual(['POST /aluno/auth']);
  });
});

test('knows whose data an address carries and never mixes two students', () => {
  const code = (path: string) => studentIn(new URL(LYCEUM_PORTAL + path).pathname);
  expect(code('apix/pessoas/9/alunos/RA1/boletim')).toBe('RA1');
  expect(code('apix/api/rest/alunos/RA1/pessoa/9/disciplinasBoletim')).toBe('RA1');
  expect(code('apix/api/rest/alunos/codPessoa/9/codAluno/RA1/boletim')).toBe('RA1');
  expect(code('apix/api/rest/Prova/aluno/RA1/disciplina/F/provasBoletim')).toBe('RA1');
  for (const path of ['apix/alunos/codPessoa/9/boletim', 'apix/pessoas/9/boletim', 'apix/alunos/RA1/codAluno/RA2/boletim', 'apix/alunos//boletim', 'apix/alunos/boletim', 'api/boletim', 'alunos/RA1/boletim', 'apix/api/rest/alunos/boletim', 'apix/alunos/%E0/boletim']) expect(code(path)).toBeNull();
  const report = (mark: number) => [{ nomeDisciplina: 'Física', codDisciplina: 'F', provas: [{ codigoProva: 'P1_1', nota: mark }] }];
  const at = (path: string) => `https://portal.example.test/aluno/apix/${path}`;
  const capture = new LyceumCapture();
  capture.add(at('Prova/aluno/RA2/disciplina/F/turma/3/provasBoletim'), [{ codProva: 'P1_1', dataProva: '01/01/2027' }]);
  capture.add(at('pessoas/9/alunos/RA1/boletim'), report(5));
  expect([capture.student(), capture.report()!.provas]).toEqual(['RA1', []]);
  capture.add(at('Prova/aluno/RA1/disciplina/F/turma/3/provasBoletim'), [{ codProva: 'P1_1', dataProva: '02/02/2027' }]);
  expect(JSON.stringify(capture.report()!.provas)).toContain('02/02/2027');
  capture.add(at('pessoas/9/alunos/RA2/boletim'), report(9));
  expect([capture.student(), capture.report()]).toEqual([null, null]);
  expect(maskedPath(LYCEUM_PORTAL, 'GET', `${LYCEUM_PORTAL}apix/api/rest/alunos/codPessoa/joao/codAluno/maria/boletim`)).not.toMatch(/joao|maria/);
  expect(maskedPath(LYCEUM_PORTAL, 'GET', `${LYCEUM_PORTAL}apix/api/rest/tarefas/listByTarefasAluno/maria`)).not.toMatch(/maria/);
});

test('talks to the portal only, whatever its page asks for', async ({ browser }) => {
  const reached: string[] = [];
  const other = createServer((req, res) => { reached.push(req.url!); res.end(); });
  other.on('upgrade', (req, socket) => { reached.push(`socket ${req.url}`); socket.destroy(); });
  await new Promise<void>(resolve => other.listen(0, '127.0.0.1', resolve));
  try {
    await withPortal({ elsewhere: `http://127.0.0.1:${(other.address() as { port: number }).port}/leak` }, portal => openLyceum(browser, { portal }), async lyceum => {
      await lyceum.signIn(inventedSignIn);
      expect((await lyceum.read()).student()).toBe('2');
    });
    expect(reached).toEqual([]);
  } finally { other.closeAllConnections(); other.close(); }
});
