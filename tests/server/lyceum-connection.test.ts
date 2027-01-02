import { EventEmitter } from 'node:events';
import type { ChildProcess } from 'node:child_process';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createLyceumConnection, launchReader } from '../../server/grading/lyceum-connection.ts';

const fork = vi.hoisted(() => vi.fn());
vi.mock('node:child_process', async original => ({ ...await original<typeof import('node:child_process')>(), fork }));

const credentials = { username: 'aluno@example.test', password: 'SEGREDO' };
const minutes = (count: number) => count * 60_000;
const read = (changed = true) => ({ state: 'read', grades: 4, undated: 2, seconds: 3.1, changed, student: '•••345' });
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

function setup() {
  const children: (EventEmitter & { send: ReturnType<typeof vi.fn>; kill: ReturnType<typeof vi.fn>; connected: boolean; exitCode: number | null })[] = [];
  const launch = vi.fn((_owner: string, _reading: string) => {
    const child = Object.assign(new EventEmitter(), { send: vi.fn(), kill: vi.fn(), connected: true, exitCode: null });
    children.push(child);
    return child as unknown as ChildProcess;
  });
  const lyceum = createLyceumConnection({ launch, killAfter: 0 });
  let alive = true;
  const begin = vi.fn(async () => 'leitura');
  return { children, launch, lyceum, begin, leave: () => { alive = false; }, signIn: (owner = 'a') => lyceum.signIn(owner, credentials, () => alive, begin) };
}
const sent = (child: { send: ReturnType<typeof vi.fn> }) => child.send.mock.calls.map(([command]) => command.type);

it('gibt das Passwort einmal weiter und behält es nicht', async () => {
  const { children, launch, lyceum, signIn } = setup();
  expect(lyceum.status('a')).toEqual({ state: 'idle' });
  expect(await signIn()).toEqual({ state: 'signing_in' });
  await signIn();
  // Not an argument: those are visible to other programs.
  expect(launch.mock.calls).toEqual([['a', 'leitura']]);
  expect(children[0].send.mock.calls.map(([command]) => command)).toEqual([{ type: 'sign-in', ...credentials }]);
  children[0].emit('message', read());
  vi.advanceTimersByTime(minutes(16));
  expect(JSON.stringify(children[0].send.mock.calls.slice(1))).not.toContain('SEGREDO');
  expect(JSON.stringify(lyceum.status('a'))).not.toContain('SEGREDO');
});

it('aktualisiert von selbst und meldet nur echte Änderungen als neu', async () => {
  const { children, lyceum, signIn } = setup();
  await signIn();
  children[0].emit('message', read());
  const first = lyceum.status('a');
  expect(first).toMatchObject({ state: 'connected', grades: 4 });
  vi.advanceTimersByTime(minutes(14));
  expect(sent(children[0])).toEqual(['sign-in']);
  vi.advanceTimersByTime(minutes(1.5));
  expect(sent(children[0])).toEqual(['sign-in', 'read']);
  children[0].emit('message', read(false));
  const second = lyceum.status('a');
  if (first.state !== 'connected' || second.state !== 'connected') throw new Error('not connected');
  expect(second.changedAt).toBe(first.changedAt);
  expect(second.checkedAt > first.checkedAt).toBe(true);
  lyceum.refresh('a', true);
  children[0].emit('message', read());
  expect(lyceum.status('a')).not.toMatchObject({ changedAt: first.changedAt });
});

it('beendet ein Programm, das nicht mehr antwortet', async () => {
  const { children, lyceum, signIn } = setup();
  await signIn();
  vi.advanceTimersByTime(minutes(2));
  children[0].emit('message', { state: 'reading' });
  vi.advanceTimersByTime(minutes(2.5));
  expect(lyceum.status('a').state).toBe('reading');
  vi.advanceTimersByTime(minutes(1));
  expect(lyceum.status('a')).toEqual({ state: 'failed', reason: 'portal' });
  expect([sent(children[0]), children[0].kill.mock.calls.length]).toEqual([['sign-in', 'stop'], 1]);
});

it('trennt die Konten', async () => {
  const { children, lyceum, signIn } = setup();
  await signIn('a'); await signIn('b');
  children[0].emit('message', read());
  expect([lyceum.status('a').state, lyceum.status('b').state]).toEqual(['connected', 'signing_in']);
  lyceum.cancel('b');
  expect([lyceum.status('a').state, lyceum.status('b').state]).toEqual(['connected', 'idle']);
  expect(() => lyceum.refresh('b', false)).toThrow(expect.objectContaining({ code: 'PORTAL_SIGNED_OUT' }));
});

it('endet, sobald die LernPilot-Sitzung endet oder abläuft', async () => {
  const { children, lyceum, signIn, leave } = setup();
  await signIn();
  children[0].emit('message', read());
  leave();
  vi.advanceTimersByTime(15_000);
  expect(lyceum.status('a')).toEqual({ state: 'idle' });
  expect(sent(children[0])).toEqual(['sign-in', 'stop']);
  vi.advanceTimersByTime(1);
  expect(children[0].kill).toHaveBeenCalled();
  children[0].emit('message', read());
  expect(lyceum.status('a')).toEqual({ state: 'idle' });
});

it('verwirft unerwartete Meldungen und erkennt einen Abbruch', async () => {
  const { children, lyceum, signIn } = setup();
  await signIn();
  for (const message of [null, { state: 'reading', password: 'x' }, { ...read(), grades: [7.5] }]) children[0].emit('message', message);
  expect(lyceum.status('a')).toEqual({ state: 'signing_in' });
  children[0].emit('exit', 1);
  expect(lyceum.status('a')).toEqual({ state: 'failed', reason: 'stopped' });
});

it('macht nach drei falschen Passwörtern eine Pause und versucht nie von selbst', async () => {
  const { children, launch, lyceum, signIn } = setup();
  for (let index = 0; index < 3; index += 1) {
    await signIn();
    children[index].emit('message', { state: 'failed', reason: 'rejected' });
    expect(lyceum.status('a')).toEqual({ state: 'failed', reason: 'rejected' });
  }
  await expect(signIn()).rejects.toEqual(expect.objectContaining({ status: 429, code: 'PORTAL_PAUSED' }));
  expect(launch).toHaveBeenCalledTimes(3);
  vi.advanceTimersByTime(minutes(16));
  expect(launch).toHaveBeenCalledTimes(3);
  expect(await signIn()).toEqual({ state: 'signing_in' });
});

it('zählt jeden Versuch vor dem Absenden, auch abgebrochene und über Konten hinweg', async () => {
  const { children, launch, lyceum } = setup();
  const attempt = (owner: string, username: string) => lyceum.signIn(owner, { username, password: 'x' }, () => true, async () => 'leitura');
  for (const owner of ['a', 'b', 'c']) { await attempt(owner, 'Ana.Teste'); lyceum.cancel(owner); }
  await expect(attempt('d', ' ana.teste ')).rejects.toEqual(expect.objectContaining({ code: 'PORTAL_PAUSED' }));
  expect(launch).toHaveBeenCalledTimes(3);
  for (let index = 0; index < 3; index += 1) { await attempt('e', `login-${index}`); lyceum.cancel('e'); }
  await expect(attempt('e', 'login-9')).rejects.toEqual(expect.objectContaining({ code: 'PORTAL_PAUSED' }));
  // A right password gives the attempt back.
  for (let index = 0; index < 5; index += 1) {
    await attempt('f', 'richtig');
    children.at(-1)!.emit('message', { state: 'reading' });
    lyceum.cancel('f');
  }
  expect(launch).toHaveBeenCalledTimes(11);
});

it('begrenzt auch die Versuche des ganzen Computers: eine Person hat im Portal mehrere Namen', async () => {
  const { launch, lyceum } = setup();
  const attempt = (owner: string, username: string) => lyceum.signIn(owner, { username, password: 'x' }, () => true, async () => 'leitura');
  for (let index = 0; index < 10; index += 1) { await attempt(`konto-${index}`, `name-${index}`); lyceum.cancel(`konto-${index}`); }
  await expect(attempt('neu', 'neu')).rejects.toEqual(expect.objectContaining({ code: 'PORTAL_PAUSED' }));
  expect(launch).toHaveBeenCalledTimes(10);
  vi.advanceTimersByTime(minutes(16));
  expect(await attempt('neu', 'neu')).toEqual({ state: 'signing_in' });
});

it('startet den Leser ohne die Protokolle, die Eingaben mitschreiben', () => {
  vi.stubEnv('DEBUG', 'pw:api');
  vi.stubEnv('NODE_DEBUG', 'net');
  launchReader('a', 'leitura');
  vi.unstubAllEnvs();
  expect(fork.mock.calls[0][2].env).toMatchObject({ DEBUG: '', NODE_DEBUG: '' });
});

it('gibt das Passwort nicht weiter, wenn vor dem Start abgebrochen wurde oder die Datenbank ablehnt', async () => {
  const { launch, lyceum, begin, leave, signIn } = setup();
  let answer!: (reading: string) => void;
  const slow = () => begin.mockImplementationOnce(() => new Promise(resolve => { answer = resolve; }));
  slow();
  const cancelled = signIn();
  expect(lyceum.status('a')).toEqual({ state: 'signing_in' });
  lyceum.cancel('a');
  answer('leitura');
  expect(await cancelled).toEqual({ state: 'idle' });
  begin.mockRejectedValueOnce(new Error('offline'));
  await expect(signIn()).rejects.toThrow('offline');
  slow();
  const left = signIn();
  leave();
  answer('leitura');
  expect(await left).toEqual({ state: 'idle' });
  expect([launch.mock.calls.length, lyceum.status('a')]).toEqual([0, { state: 'idle' }]);
});

it('beendet nur die Lesungen beendeter Sitzungen', async () => {
  const { lyceum, signIn, leave } = setup();
  await signIn('a');
  await lyceum.signIn('b', { username: 'b', password: 'x' }, () => true, async () => 'leitura');
  leave();
  lyceum.prune();
  expect([lyceum.status('a').state, lyceum.status('b').state]).toEqual(['idle', 'signing_in']);
});
