import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { createApiServer } from '../../server/app.ts';
import { ApiError, unauthenticated } from '../../server/errors.ts';
import { translateLyceumReport } from '../../server/grading/lyceum-format.ts';
import { previewPortalImport, type PortalGateway, type PortalSnapshot } from '../../server/grading/portal-gateway.ts';
import type { LyceumConnection } from '../../server/grading/lyceum-connection.ts';
import type { InfrastructureGateway, ProviderSession } from '../../server/types.ts';
import { PORTAL_TERMS, type ConfirmPortalImport } from '../../src/shared/contracts/portal-import.ts';
import { fictionalOptions, fictionalReport } from '../fixtures/lyceum-report.ts';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const translate = (corrected = false) => translateLyceumReport(fictionalReport(corrected), fictionalOptions(corrected ? 2 : 1));
const one = (nota: unknown, extra: Record<string, unknown> = {}, scale: { min: number; max: number } | null = { min: 0, max: 10 }) =>
  translateLyceumReport({ boletim: [{ nomeDisciplina: 'Física', codDisciplina: 'F', provas: [{ codigoProva: 'P1_1', nota, ...extra }] }] },
    { ...fictionalOptions(1), scale });

describe('Übersetzung des Lyceum-Formats', () => {
  it('übernimmt nur Fächer, Zeiträume und vorhandene Noten', () => {
    const { batch, notices } = translate();
    expect(batch.subjects).toEqual([{ externalId: 'MAT-01', name: 'Matemática' }, { externalId: 'POR-01', name: 'Língua Portuguesa' }]);
    expect(batch.periods.map(period => period.externalId)).toEqual(['1']);
    expect(batch.grades.map(grade => [grade.externalId, grade.label, grade.kind, grade.value, grade.recordedOn])).toEqual([
      ['MAT-01:P1_1', 'Prova 1', 'assessment', 6.5, '2027-03-17'],
      ['MAT-01:D1_1', 'Trabalho', 'assessment', 9, '2027-06-30'],
      ['MAT-01:media:1', 'Média oficial', 'official_total', 7.75, '2027-06-30'],
      ['POR-01:P1_1', 'Redação', 'assessment', 8.25, '2027-06-30'],
    ]);
    expect(notices).toEqual([
      { code: 'no_date', count: 2, examples: ['Matemática: Trabalho', 'Língua Portuguesa: Redação'] },
      { code: 'invalid_grade', count: 1, examples: ['Língua Portuguesa: Leitura'] },
    ]);
    expect(JSON.stringify(batch)).not.toMatch(/docente|990001|97,5|formula/i);
  });
  it('behält Kennungen bei einer Korrektur und rundet auf vier Stellen', () => {
    const grades = new Map(translate(true).batch.grades.map(grade => [grade.externalId, grade.value]));
    expect(grades.get('MAT-01:P1_1')).toBe(7.5);
    expect(grades.get('MAT-01:P2_1')).toBe(8);
    expect(grades.get('MAT-01:media:1')).toBe(8.1667);
  });
  it('entfernt unsichtbare Zeichen, die die Leserichtung drehen, und trennt Schuljahre', () => {
    const { batch } = translateLyceumReport({ boletim: [{ nomeDisciplina: 'Fí\u202esica\u2066', codDisciplina: 'F', provas: [
      { codigoProva: 'P1_1', nomeProva: 'Prova \u202e1', nota: 6 }] }] }, { ...fictionalOptions(1),
      periods: fictionalOptions(1).periods.map(period => ({ ...period, id: `2027-${period.code}` })) });
    expect(JSON.stringify(batch)).not.toMatch(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/);
    expect(batch.grades[0]).toMatchObject({ externalId: 'F:2027-1:P1_1', period: '2027-1' });
    expect(batch.periods[0]).not.toHaveProperty('id');
  });
  it('zählt berechnete Durchschnitte des Portals nie als einzelne Note', () => {
    const { batch, notices } = translateLyceumReport({ boletim: [{ nomeDisciplina: 'Física', codDisciplina: 'F', provas: [
      { codigoProva: 'P1_1', nomeProva: 'Prova 1', nota: 6 }, { codigoProva: 'MS1', nomeProva: 'Média', nota: '7,0', periodo: { subPeriodo: { codSubPeriodo: 1 } } },
      { codigoProva: 'MF_1', nomeProva: 'Média Final', nota: 8 }, { codigoProva: 'X_1', nomeProva: 'Médias e medianas', nota: 9 },
    ], mediaSubperiodos: [{ nota: 7, periodo: { subPeriodo: { codSubPeriodo: 1 } } }] }] }, fictionalOptions(1));
    expect(batch.grades.map(({ label, kind }) => [label, kind])).toEqual([['Prova 1', 'assessment'],
      ['Média Final', 'official_total'], ['Médias e medianas', 'assessment'], ['Média oficial', 'official_total']]);
    expect(notices).toMatchObject([{ code: 'no_date', count: 2 }]);
  });
  it('rät bei unklaren Werten nicht', () => {
    for (const value of ['10/20', 'AB', '8,5 pontos', true, {}]) {
      const { batch, notices } = one(value);
      expect(batch.grades, String(value)).toEqual([]);
      expect(notices[0].code).toBe('invalid_grade');
    }
    for (const value of ['', '  ', null, undefined]) expect(one(value)).toMatchObject({ batch: { grades: [], subjects: [] }, notices: [] });
    expect(one(11).notices[0].code).toBe('out_of_scale');
    expect(one(0).batch.grades[0].value).toBe(0);
    expect(one(5, { codigoProva: 'P1_9' }).notices[0].code).toBe('unknown_period');
    expect(one(5, { codigoProva: 'x'.repeat(130) + '_1' }).notices[0].code).toBe('invalid_code');
    expect(one(11, {}, null).batch.grades[0].scale).toBeNull();
  });
  it('liest Datum und Höchstwert nur aus gültigen Angaben', () => {
    const read = (dataProva: unknown, notaMaxima?: unknown) => translateLyceumReport({
      boletim: [{ nomeDisciplina: 'FÍSICA', codDisciplina: 'F', provas: [{ codigoProva: 'P1_1', nota: 45 }] }],
      provas: [{ subject: 'Fisica', items: [{ codProva: 'P1_1', dataProva, notaMaxima }] }] },
    { ...fictionalOptions(1), scale: null }).batch.grades[0];
    expect(read('05/04/2027', '100').scale).toEqual({ min: 0, max: 100 });
    // 01:00 UTC is still the previous day in São Paulo.
    expect(read(Date.UTC(2027, 3, 5, 1)).recordedOn).toBe('2027-04-04');
    expect(read('31/02/2027').recordedOn).toBe('2027-06-30');
  });
  it('unterscheidet ähnliche Codes, meldet doppelte und verträgt unerwartete Formen', () => {
    const report = (codes: string[]) => translateLyceumReport({ boletim: [{ nomeDisciplina: 'Física', codDisciplina: 'F 1',
      provas: codes.map(codigoProva => ({ codigoProva, nota: 5 })) }] }, fictionalOptions(1));
    expect(new Set(report(['P 1_1', 'P/1_1']).batch.grades.map(grade => grade.externalId)).size).toBe(2);
    expect(report(['P1_1', 'P1_1'])).toMatchObject({ batch: { grades: [{}] }, notices: [{ code: 'no_date' }, { code: 'duplicate' }] });
    for (const boletim of [null, 'erro', {}, [null, 3, { provas: 'x' }]]) {
      expect(translateLyceumReport({ boletim }, fictionalOptions(1)).batch.grades).toEqual([]);
    }
  });
});

const snapshot = (corrected = false, change: Partial<PortalSnapshot> = {}): PortalSnapshot => ({
  received_at: '2027-07-01T10:00:00+00:00', ...translate(corrected), links: [], entries: [],
  subjects: [{ id: uuid(1), name: 'matematica', archived: false }, { id: uuid(2), name: 'Língua Portuguesa', archived: true }],
  periods: [{ id: uuid(3), name: 'Meu semestre', archived: false, starts_on: '2027-02-01', ends_on: '2027-06-30' }], ...change,
});
const links = [
  { kind: 'subject' as const, external_id: 'MAT-01', id: uuid(1) }, { kind: 'subject' as const, external_id: 'POR-01', id: uuid(2) },
  { kind: 'period' as const, external_id: '1', id: uuid(3) }];
const stored = (change: Partial<PortalSnapshot['entries'][number]> = {}): PortalSnapshot['entries'][number] => ({
  external_id: 'MAT-01:P1_1', subject_id: uuid(1), period_id: uuid(3), kind: 'assessment', label: 'Prova 1', value: 6.5,
  scale_min: 0, scale_max: 10, weight: null, recorded_on: '2027-03-17', personal_value: null, personal_weight: null, ...change });
const status = (input: PortalSnapshot, id = 'MAT-01:P1_1') => {
  const row = previewPortalImport(input).grades.find(grade => grade.externalId === id)!;
  return [row.status, row.reason];
};

describe('Vorschau', () => {
  it('schlägt eigene Fächer nach Namen und Zeiträume nach Datum vor, archivierte nie', () => {
    const preview = previewPortalImport(snapshot());
    expect(preview.subjects.map(row => row.suggestedId)).toEqual([uuid(1), null]);
    expect(preview.periods[0].suggestedId).toBe(uuid(3));
    expect(preview.grades.every(grade => grade.status === 'new')).toBe(true);
  });
  it('erkennt unverändert, geändert, Konflikt und fehlende Einträge', () => {
    expect(status(snapshot(false, { links, entries: [stored()] }))).toEqual(['unchanged', null]);
    expect(status(snapshot(true, { links, entries: [stored()] }))).toEqual(['changed', null]);
    expect(status(snapshot(true, { links, entries: [stored({ personal_value: 9 })] }))).toEqual(['conflict', null]);
    expect(status(snapshot(true, { links, entries: [stored({ personal_weight: 2 })] }))).toEqual(['conflict', null]);
    expect(previewPortalImport(snapshot(true, { links, entries: [stored({ external_id: 'MAT-01:OLD' })] })).missing).toBe(1);
  });
  it('sperrt Noten, die nicht sicher gespeichert werden können', () => {
    expect(status(snapshot(false, { links }), 'POR-01:P1_1')).toEqual(['blocked', 'archived']);
    expect(status(snapshot(true, { links, entries: [stored({ subject_id: uuid(9) })] }))).toEqual(['blocked', 'moved']);
    expect(status(snapshot(true, { links, entries: [stored({ scale_max: 100, personal_value: 50 })] }))).toEqual(['blocked', 'personal_out_of_scale']);
    const base = snapshot(false, { links });
    base.batch.grades[0].scale = null;
    expect(status(base)).toEqual(['blocked', 'no_scale']);
  });
});

describe('API', () => {
  const origin = 'http://127.0.0.1:5173';
  const path = '/api/v1/portal-import';
  const user = { id: uuid(100), email: 'aluno@example.test' };
  let server: ReturnType<typeof createApiServer>;
  let base: string;
  let calls: ConfirmPortalImport[];
  let steps: string[];
  let failure: Error | undefined;
  let connection: { [K in keyof LyceumConnection]: Mock<LyceumConnection[K]> };
  let enabled = true;
  let headers: Record<string, string>;
  let logs: unknown[];
  const call = (method: string, body?: unknown, extra: Record<string, string> = {}, query = '') =>
    fetch(base + path + query, { method, headers: { ...headers, ...extra }, body: body === undefined ? undefined : JSON.stringify(body) });

  beforeEach(async () => {
    calls = []; steps = []; failure = undefined; logs = [];
    const portal: PortalGateway = {
      preview: async () => previewPortalImport(snapshot()),
      begin: async (_session, consent) => { steps.push(`begin ${consent.allowedBy}`); return uuid(50); }, discard: async () => { steps.push('discard'); },
      erase: async () => { steps.push('erase'); },
      confirm: async (_session, input) => { if (failure) throw failure; calls.push(input); return { created: 4, updated: 0 }; },
    };
    const provider: ProviderSession = { accessToken: 'synthetic', refreshToken: 'synthetic', expiresAt: Date.now() + 3_600_000, user };
    connection = { status: vi.fn(() => ({ state: 'reading' as const })), signIn: vi.fn(async (_owner, _credentials, _alive, begin) => { await begin(); return { state: 'signing_in' as const }; }), prune: vi.fn(), refresh: vi.fn(() => ({ state: 'reading' as const })),
      cancel: vi.fn(() => ({ state: 'idle' as const })), close: vi.fn() };
    server = createApiServer({ frontendOrigin: origin, portal, logger: entry => logs.push(entry), lyceum: enabled ? connection : undefined,
      gateway: { login: async ({ password }: { password: string }) => { if (password === 'wrong') throw unauthenticated(); return provider; }, verify: async () => user, logout: async () => undefined } as unknown as InfrastructureGateway });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const next = async (response: Response) => ({ Origin: origin, 'Content-Type': 'application/json',
      Cookie: response.headers.get('set-cookie')!.split(';')[0], 'X-CSRF-Token': (await response.json()).data.csrfToken });
    headers = await next(await fetch(`${base}/api/v1/auth/csrf`));
    headers = await next(await fetch(`${base}/api/v1/auth/login`, { method: 'POST', headers,
      body: JSON.stringify({ email: user.email, password: 'Synthetic-test-password-12' }) }));
  });
  afterEach(async () => { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); });

  it('liefert die Vorschau und bestätigt nur Version und Zuordnung', async () => {
    expect((await (await call('GET')).json()).data.preview.revision).toBe(1);
    const input = { revision: 1, subjects: [{ externalId: 'MAT-01', id: uuid(1) }], periods: [{ externalId: '1', id: null }] };
    const saved = await call('POST', input);
    expect([saved.status, await saved.json()]).toEqual([200, { data: { created: 4, updated: 0 } }]);
    expect(calls).toEqual([input]);
  });
  it('löscht alles aus dem Portal nur für das angemeldete Konto und beendet vorher die Verbindung', async () => {
    expect((await call('DELETE', undefined, { 'X-CSRF-Token': 'x'.repeat(43) })).status).toBe(403);
    expect((await call('DELETE', undefined, { Origin: 'https://example.test' })).status).toBe(403);
    expect((await call('DELETE', undefined, { 'X-LernPilot-User-Id': uuid(8) })).status).toBe(409);
    expect((await call('DELETE', undefined, {}, '?owner=x')).status).toBe(404);
    expect([steps, connection.cancel.mock.calls]).toEqual([[], []]);
    // An open session on a shared computer is not enough.
    expect((await call('DELETE', {})).status).toBe(400);
    expect((await call('DELETE', { password: 'x' })).status).toBe(400);
    expect((await call('DELETE', { password: 'wrong', confirm: true })).status).toBe(403);
    expect([steps, connection.cancel.mock.calls]).toEqual([[], []]);
    const done = await call('DELETE', { password: 'Synthetic-test-password-12', confirm: true });
    expect([done.status, await done.json(), steps]).toEqual([200, { data: { deleted: true } }, ['erase']]);
    expect(connection.cancel).toHaveBeenCalledWith(user.id);
  });
  it('steuert die Portalverbindung nur für das angemeldete Konto und nimmt nichts anderes an', async () => {
    const window = (method: string, body?: unknown, extra: Record<string, string> = {}) =>
      fetch(`${base}${path}/connection`, { method, headers: { ...headers, ...extra }, body: body === undefined ? undefined : JSON.stringify(body) });
    expect(await (await window('GET')).json()).toEqual({ data: { state: 'reading' } });
    const consent = { allowedBy: 'guardian', terms: PORTAL_TERMS, school: true };
    const secret = { username: ' aluno@example.test ', password: ' senha fictícia ', consent };
    const started = await window('POST', secret);
    expect([started.status, await started.text()]).toEqual([202, '{"data":{"state":"signing_in"}}']);
    // The password is passed on exactly as typed.
    expect(connection.signIn).toHaveBeenCalledWith(user.id, { username: 'aluno@example.test', password: ' senha fictícia ' }, expect.any(Function), expect.any(Function));
    expect((await window('POST', { dates: true })).status).toBe(202);
    expect(connection.refresh).toHaveBeenCalledWith(user.id, true);
    expect((await window('DELETE')).status).toBe(200);
    expect(connection.cancel).toHaveBeenCalledWith(user.id);
    // Who allowed it is recorded before the reading, and what was read is thrown away after it.
    expect(steps).toEqual(['begin guardian', 'discard']);
    for (const body of [{}, { dates: 'x' }, { dates: true, password: 'x' }, { dates: true, owner: uuid(7) }, { password: 'x' }, { ...secret, portal: 'https://example.test' }, { ...secret, password: 'SEGREDO'.repeat(40) },
      { ...secret, consent: undefined }, { ...secret, consent: { ...consent, allowedBy: 'friend' } }, { ...secret, consent: { ...consent, terms: '2020-01-01' } },
      { ...secret, consent: { ...consent, school: false } }]) {
      const refused = await window('POST', body);
      expect(refused.status, JSON.stringify(body)).toBe(400);
      expect(await refused.text()).not.toContain('SEGREDO');
    }
    expect((await window('POST', secret, { 'X-CSRF-Token': 'x'.repeat(43) })).status).toBe(403);
    expect((await window('POST', secret, { Origin: 'https://example.test' })).status).toBe(403);
    expect((await window('POST', secret, { 'X-LernPilot-User-Id': uuid(8) })).status).toBe(409);
    expect((await fetch(`${base}${path}/connection`)).status).toBe(401);
    expect(connection.signIn).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(logs)).not.toMatch(/senha|aluno@/);
  });
  it('beendet die Portalsitzung mit der LernPilot-Sitzung', async () => {
    await fetch(`${base}${path}/connection`, { method: 'POST', headers, body: JSON.stringify({ username: 'a', password: 'b', consent: { allowedBy: 'adult', terms: PORTAL_TERMS, school: true } }) });
    const alive = connection.signIn.mock.calls[0][2];
    expect(alive()).toBe(true);
    await fetch(`${base}/api/v1/auth/logout`, { method: 'POST', headers });
    expect(alive()).toBe(false);
    expect(connection.prune).toHaveBeenCalled();
  });
  describe('ohne Freigabe auf diesem Computer', () => {
    beforeAll(() => { enabled = false; });
    afterAll(() => { enabled = true; });
    it('ist die Portalverbindung nicht verfügbar', async () => {
      expect(await (await fetch(`${base}${path}/connection`, { headers })).json()).toEqual({ data: { state: 'unavailable' } });
      expect((await fetch(`${base}${path}/connection`, { method: 'POST', headers, body: '{"dates":false}' })).status).toBe(404);
    });
  });
  it('nimmt keine Noten und keine ungültige Zuordnung an', async () => {
    const valid = { revision: 1, subjects: [], periods: [] };
    for (const body of [{}, { ...valid, revision: 0 }, { ...valid, grades: [{ value: 10 }] }, { ...valid, ownerId: uuid(7) },
      { ...valid, subjects: [{ externalId: 'A', id: 'x' }] }, { ...valid, subjects: [{ externalId: 'A', id: null }, { externalId: 'A', id: null }] },
      { ...valid, subjects: [{ externalId: 'A', id: uuid(1) }, { externalId: 'B', id: uuid(1) }] }]) {
      expect((await call('POST', body)).status, JSON.stringify(body)).toBe(400);
    }
    expect((await call('PUT')).status).toBe(405);
    expect((await call('GET', undefined, {}, '?x=1')).status).toBe(404);
    expect(calls).toEqual([]);
  });
  it('verlangt Anmeldung, CSRF-Token und dasselbe Konto und meldet veraltete Vorschauen', async () => {
    const valid = { revision: 1, subjects: [], periods: [] };
    expect((await fetch(base + path)).status).toBe(401);
    expect((await call('POST', valid, { 'X-CSRF-Token': 'x'.repeat(43) })).status).toBe(403);
    expect((await call('GET', undefined, { 'X-CSRF-Token': 'x'.repeat(43) })).status).toBe(409);
    expect((await call('POST', valid, { 'X-LernPilot-User-Id': uuid(8) })).status).toBe(409);
    expect(calls).toEqual([]);
    failure = new ApiError(409, 'PORTAL_CHANGED', 'Geändert.');
    expect((await (await call('POST', valid)).json()).error.code).toBe('PORTAL_CHANGED');
  });
});
