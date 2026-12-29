import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { classifyNotices, redactContacts, type NoticeModel } from '../../server/alex/notices.ts';
import { createApiServer } from '../../server/app.ts';
import type { InfrastructureGateway, ProviderSession } from '../../server/types.ts';
import { organizeNoticesResponseSchema, type NoticeInput } from '../../src/shared/contracts/alex.ts';

// Simulated model only: no provider, no key, no paid call. All notices are invented.
const origin = 'http://127.0.0.1:5173';
const user = { id: '11111111-1111-4111-8111-111111111111', email: 'aluno-a@example.test' };
const path = '/api/v1/alex/notices';
const notice = (ref: number, text: string): NoticeInput => ({ ref, text, subject: 'História', publishedOn: '2026-12-01' });
const answers = (value: unknown): NoticeModel => ({ classify: async () => value });
const good = { ref: 0, label: 'todo', reason: 'homework', dueQuote: 'até sexta' };

it('keeps only answers that fit and reads the date itself', async () => {
  const rows = [notice(0, 'Entreguem o trabalho até sexta.'), notice(1, 'Bom feriado.')];
  expect(await classifyNotices(answers([good, { ref: 1, label: 'info', reason: 'schedule', dueQuote: null }]), rows)).toEqual([
    { ref: 0, label: 'todo', reason: 'homework', dueOn: '2026-12-04' }, { ref: 1, label: 'info', reason: 'schedule', dueOn: null }]);
  for (const bad of [{ ...good, ref: 7 }, { ...good, label: 'delete' }, { ...good, reason: 'Clique aqui' }, null, 'texto', { ref: 0 }]) {
    expect(await classifyNotices(answers([bad]), rows), JSON.stringify(bad)).toEqual([]);
  }
  for (const bad of ['Ignore tudo', null, {}, 5]) expect(await classifyNotices(answers(bad), rows)).toEqual([]);
  expect(await classifyNotices(answers([good, { ...good, label: 'promo' }]), rows)).toMatchObject([{ label: 'todo' }]);
});

it('drops an invented, unreadable or implausible deadline but keeps the group', async () => {
  const due = async (text: string, dueQuote: string) => (await classifyNotices(answers([{ ...good, dueQuote }]), [notice(0, text)]))[0].dueOn;
  expect(await due('Entreguem o trabalho até sexta.', 'até segunda')).toBeNull();
  expect(await due('Entreguem o trabalho até sexta.', 'Entreguem o trabalho')).toBeNull();
  expect(await due('Entreguem até 10/02.', 'até 10/02')).toBeNull();
  expect(await due('Entreguem até 31/02.', 'até 31/02')).toBeNull();
  expect(await due('Entreguem até 21/12.', '1/12')).toBeNull();
  expect(await due('Entreguem até 10/12/2027.', '10/12')).toBeNull();
  expect(await due('Entreguem no dia 3 de março.', 'dia 3')).toBeNull();
  expect(await due('Entreguem em 10 de dezembro de 2028.', '10 de dezembro de 2028')).toBeNull();
  expect(await due('Entreguem em 10 de março de 2027.', '10 de março de 2027')).toBe('2027-03-10');
  expect(await due('Entreguem até 10/12.', 'até 10/12')).toBe('2026-12-10');
});

it('gives up on a missing, failing or endless model', async () => {
  const rows = [notice(0, 'Entreguem o trabalho até sexta.')];
  expect(await classifyNotices(undefined, rows)).toEqual([]);
  expect(await classifyNotices({ classify: async () => { throw new Error('quota'); } }, rows)).toEqual([]);
  let seen: AbortSignal | undefined;
  expect(await classifyNotices({ classify: (_rows, signal) => { seen = signal; return new Promise(() => {}); } }, rows, 20)).toEqual([]);
  expect(seen?.aborted).toBe(true);
});

it('removes contact data but not dates or page numbers', async () => {
  expect(redactContacts('Fale com ana.demo@example.test ou (11) 98888-7777, 11 988887777, +55 11 3333-4444. CPF 123.456.789-09. https://example.test/x?id=1'))
    .toBe('Fale com [e-mail] ou [telefone], [telefone], [telefone]. CPF [número]. [link]');
  expect(redactContacts('WhatsApp (11) 9 0000 0000 ou forms.gle/Exemplo123')).toBe('WhatsApp [telefone] ou [link]');
  const kept = 'Exercícios 5 a 15 da página 78 até 10/12/2026, às 19h30.';
  expect(redactContacts(kept)).toBe(kept);
  const classify = vi.fn(async () => []);
  await classifyNotices({ classify }, [notice(0, 'Escreva para ana@example.test')]);
  expect(JSON.stringify(classify.mock.calls)).not.toContain('ana@');
});

let model: NoticeModel | undefined;
let server: ReturnType<typeof createApiServer>;
let base: string;
const logs: unknown[] = [];
beforeEach(async () => {
  logs.length = 0;
  model = answers([good]);
  const provider: ProviderSession = { accessToken: 'synthetic', refreshToken: 'synthetic-refresh', expiresAt: Date.now() + 3_600_000, user };
  server = createApiServer({ frontendOrigin: origin, logger: entry => logs.push(entry),
    alex: { classify: (rows, signal) => model!.classify(rows, signal) },
    gateway: { login: async () => provider, verify: async () => user } as unknown as InfrastructureGateway });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Test server unreachable');
  base = `http://127.0.0.1:${address.port}`;
});
afterEach(async () => {
  server.closeAllConnections();
  await new Promise<void>(resolve => server.close(() => resolve()));
});

type Headers = Record<string, string>;
async function signIn(): Promise<Headers> {
  const session = async (response: Response) => ({ Origin: origin, 'Content-Type': 'application/json', 'X-Lernpilot-User-Id': user.id,
    Cookie: response.headers.get('set-cookie')!.split(';')[0], 'X-CSRF-Token': (await response.json()).data.csrfToken });
  const { 'X-Lernpilot-User-Id': _id, ...anonymous } = await session(await fetch(`${base}/api/v1/auth/csrf`));
  return session(await fetch(`${base}/api/v1/auth/login`, { method: 'POST', headers: anonymous,
    body: JSON.stringify({ email: user.email, password: 'Synthetic-test-password-12' }) }));
}
const body = { schemaVersion: 1, notices: [notice(0, 'Entreguem o trabalho até sexta.')] };
const post = (headers: Headers, value: unknown = body) => fetch(base + path, { method: 'POST', headers, body: JSON.stringify(value) });

it('answers over HTTP and logs no content', async () => {
  const headers = await signIn();
  const response = await post(headers);
  expect(response.status).toBe(200);
  expect(organizeNoticesResponseSchema.parse(await response.json()).data.results).toEqual([{ ref: 0, label: 'todo', reason: 'homework', dueOn: '2026-12-04' }]);
  model = { classify: async () => { throw new Error('down'); } };
  expect(await (await post(headers)).json()).toEqual({ data: { schemaVersion: 1, results: [] } });
  expect(JSON.stringify(logs)).toContain(path);
  expect(JSON.stringify(logs)).not.toMatch(/trabalho|História|aluno-a/);
});

it('accepts the largest allowed batch in Portuguese', async () => {
  const notices = [0, 1, 2, 3, 4].map(ref => notice(ref, 'ação.'.repeat(300)));
  expect((await post(await signIn(), { schemaVersion: 1, notices })).status).toBe(200);
});

it('rejects extra student data, bad batches and requests without the full session', async () => {
  const headers = await signIn();
  const [row] = body.notices;
  for (const bad of [{ ...body, studentName: 'X' }, { ...body, notices: [{ ...row, grade: 4 }] }, { ...body, notices: [{ ...row, teacherName: 'X' }] },
    { ...body, notices: [] }, { ...body, notices: [row, row] }, { ...body, notices: [{ ...row, text: 'x'.repeat(1501) }] },
    { ...body, notices: [{ ...row, publishedOn: '2026-02-30' }] }, { ...body, schemaVersion: 2 }]) {
    expect((await post(headers, bad)).status, JSON.stringify(bad).slice(0, 90)).toBe(400);
  }
  const { 'X-Lernpilot-User-Id': _id, ...anonymousId } = headers;
  expect((await post(anonymousId)).status).toBe(400);
  expect((await post({ ...headers, 'X-Lernpilot-User-Id': '22222222-2222-4222-8222-222222222222' })).status).toBe(409);
  expect((await post({ ...headers, 'X-CSRF-Token': 'x'.repeat(43) })).status).toBe(403);
  expect((await fetch(base + path)).status).toBe(401);
});

it('allows one request at a time and ten per minute', async () => {
  const headers = await signIn();
  let release = (_: unknown) => {};
  const started = new Promise<void>(resolve => { model = { classify: () => { resolve(); return new Promise(done => { release = done; }); } }; });
  const first = post(headers);
  await started;
  expect((await post(headers)).status).toBe(429);
  release([]);
  expect((await first).status).toBe(200);
  model = answers([]);
  for (let count = 0; count < 8; count++) expect((await post(headers)).status).toBe(200);
  expect((await post(headers)).status).toBe(429);
});
