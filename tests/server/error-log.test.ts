import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApiServer } from '../../server/app.ts';
import { createErrorLog, describeFault, groupFaults, readErrorLog, type Fault } from '../../server/error-log.ts';
import type { CrashReport } from '../../src/shared/contracts/crash.ts';
import type { InfrastructureGateway } from '../../server/types.ts';

const origin = 'http://127.0.0.1:5173';
const crash: CrashReport = { kind: 'render', area: '/account/grades', name: 'TypeError', places: ['index-a1B2.js:12:345'] };

describe('fault log over HTTP', () => {
  let server: ReturnType<typeof createApiServer>;
  let base: string;
  let faults: Fault[];
  beforeEach(async () => {
    faults = [];
    // A gateway without functions: whatever is called fails like a fault nobody planned for.
    const gateway = { login: () => { throw new TypeError('ana@example.test has 4,5 in Matemática'); } } as unknown as InfrastructureGateway;
    server = createApiServer({ gateway, frontendOrigin: origin, onFault: fault => faults.push(fault) });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1`;
  });
  afterEach(async () => { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); });
  const send = (body: unknown, headers: Record<string, string> = { Origin: origin }) =>
    fetch(`${base}/crashes`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });

  it('takes the report of a crashed page without a session', async () => {
    const response = await send(crash);
    expect([response.status, response.headers.get('set-cookie')]).toEqual([202, null]);
    expect(faults).toEqual([crash]);
  });

  it('refuses everything that could carry something typed, other pages and other sites', async () => {
    for (const body of [{ ...crash, message: 'ana@example.test' }, { ...crash, area: '/reset-password#token' }, { ...crash, name: 'Ana tirou 4,5' },
      { ...crash, places: ['ana@example.test'] }, { ...crash, places: Array(6).fill(crash.places[0]) }]) expect((await send(body)).status).toBe(400);
    expect((await send(crash, { Origin: 'https://example.test' })).status).toBe(403);
    expect((await send(crash, {})).status).toBe(403);
    expect(faults).toEqual([]);
  });

  it('stops a page that reports in a loop', async () => {
    const answers = await Promise.all(Array.from({ length: 12 }, () => send(crash)));
    expect(answers.filter(answer => answer.status === 429)).toHaveLength(2);
    expect(faults).toHaveLength(10);
  });

  it('notes where the server failed, without the message and without the request', async () => {
    const pre = await fetch(`${base}/auth/csrf`);
    const { data } = await pre.json();
    const response = await fetch(`${base}/auth/login`, { method: 'POST', headers: { Origin: origin, Cookie: pre.headers.get('set-cookie')!.split(';')[0], 'X-CSRF-Token': data.csrfToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'ana@example.test', password: 'Synthetic-test-password-12' }) });
    expect(response.status).toBe(503);
    expect(faults).toMatchObject([{ kind: 'request', area: '/api/v1/auth/login', name: 'TypeError' }]);
    expect(faults[0].places.some(place => /^server\/app\.ts:\d+:\d+$/.test(place))).toBe(true);
    expect(JSON.stringify(faults) + await response.text()).not.toMatch(/ana@|Matem|ynthetic|home|Users/);
    await fetch(`${base}/auth/me`); // 401: expected, nobody has to look at it
    expect(faults).toHaveLength(1);
  });
});

it('describes a fault by the files of the project only', () => {
  const error = new RangeError('first line\n    at server/grades-of-ana.ts:1:1\nanother');
  error.stack = `RangeError: first line\nsecond\n    at pick (file:///home/ana/lernpilot/server/exams/gateway.ts:10:5)\n    at C:\\Users\\Ana\\lernpilot\\server\\app.ts:20:7\n    at node:internal/process:1:2\n    at file:///home/ana/lernpilot/node_modules/zod/index.js:3:4`;
  expect(describeFault('process', 'server', error)).toEqual({ kind: 'process', area: 'server', name: 'RangeError', places: ['server/exams/gateway.ts:10:5', 'server/app.ts:20:7'] });
  expect(describeFault('process', 'server', 'ana@example.test')).toEqual({ kind: 'process', area: 'server', name: 'Error', places: [] });
});

describe('fault log file', () => {
  let folder: string; let path: string; let time: Date;
  beforeEach(() => { folder = mkdtempSync(join(tmpdir(), 'lp-errors-')); path = join(folder, 'inner', 'errors.jsonl'); time = new Date('2027-01-02T08:00:00Z'); });
  afterEach(() => rmSync(folder, { recursive: true, force: true }));

  it('keeps 14 days, counts equal faults together and skips broken lines', () => {
    const log = createErrorLog(path, () => time);
    log.add(crash);
    time = new Date('2027-01-10T08:00:00Z');
    log.add(crash); log.add({ ...crash, name: 'RangeError' });
    appendFileSync(path, '{"broken":\n');
    expect(groupFaults(readErrorLog(path, time)).map(group => [group.name, group.count])).toEqual([['TypeError', 2], ['RangeError', 1]]);
    time = new Date('2027-01-17T08:00:00Z');
    log.prune();
    expect(readFileSync(path, 'utf8').trim().split('\n')).toHaveLength(2);
    if (process.platform !== 'win32') expect(statSync(path).mode & 0o777).toBe(0o600);
  });

  it('never grows without end and never throws', () => {
    const log = createErrorLog(path, () => time);
    log.add(crash);
    appendFileSync(path, readFileSync(path, 'utf8').repeat(9000));
    log.add({ ...crash, name: 'RangeError' });
    expect(statSync(path).size).toBeLessThan(700_000);
    expect(readErrorLog(path, time).at(-1)?.name).toBe('RangeError');
    const blocked = createErrorLog(join(path, 'below-a-file'));
    expect(() => { blocked.prune(); blocked.add(crash); }).not.toThrow();
    expect(existsSync(join(path, 'below-a-file'))).toBe(false);
  });
});
