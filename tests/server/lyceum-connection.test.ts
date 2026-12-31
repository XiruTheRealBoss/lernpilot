import { EventEmitter } from 'node:events';
import type { ChildProcess } from 'node:child_process';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createLyceumConnection } from '../../server/grading/lyceum-connection.ts';

const credentials = { username: 'aluno@example.test', password: 'SEGREDO' };
const minutes = (count: number) => count * 60_000;
const read = (changed = true) => ({ state: 'read', grades: 4, undated: 2, seconds: 3.1, changed, student: '•••345' });
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

function setup() {
  const children: (EventEmitter & { send: ReturnType<typeof vi.fn>; kill: ReturnType<typeof vi.fn>; connected: boolean; exitCode: number | null })[] = [];
  const launch = vi.fn((_owner: string) => {
    const child = Object.assign(new EventEmitter(), { send: vi.fn(), kill: vi.fn(), connected: true, exitCode: null });
    children.push(child);
    return child as unknown as ChildProcess;
  });
  const lyceum = createLyceumConnection({ launch, killAfter: 0 });
  let alive = true;
  return { children, launch, lyceum, leave: () => { alive = false; }, signIn: (owner = 'a') => lyceum.signIn(owner, credentials, () => alive) };
}
const sent = (child: { send: ReturnType<typeof vi.fn> }) => child.send.mock.calls.map(([command]) => command.type);

it('gibt das Passwort einmal weiter und behält es nicht', () => {
  const { children, launch, lyceum, signIn } = setup();
  expect(lyceum.status('a')).toEqual({ state: 'idle' });
  expect(signIn()).toEqual({ state: 'signing_in' });
  signIn();
  // Not an argument: those are visible to other programs.
  expect(launch.mock.calls).toEqual([['a']]);
  expect(children[0].send.mock.calls.map(([command]) => command)).toEqual([{ type: 'sign-in', ...credentials }]);
  children[0].emit('message', read());
  vi.advanceTimersByTime(minutes(16));
  expect(JSON.stringify(children[0].send.mock.calls.slice(1))).not.toContain('SEGREDO');
  expect(JSON.stringify(lyceum.status('a'))).not.toContain('SEGREDO');
});

it('aktualisiert von selbst und meldet nur echte Änderungen als neu', () => {
  const { children, lyceum, signIn } = setup();
  signIn();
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

it('trennt die Konten', () => {
  const { children, lyceum, signIn } = setup();
  signIn('a'); signIn('b');
  children[0].emit('message', read());
  expect([lyceum.status('a').state, lyceum.status('b').state]).toEqual(['connected', 'signing_in']);
  lyceum.cancel('b');
  expect([lyceum.status('a').state, lyceum.status('b').state]).toEqual(['connected', 'idle']);
  expect(() => lyceum.refresh('b', false)).toThrow(expect.objectContaining({ code: 'PORTAL_SIGNED_OUT' }));
});

it('endet, sobald die LernPilot-Sitzung endet oder abläuft', () => {
  const { children, lyceum, signIn, leave } = setup();
  signIn();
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

it('verwirft unerwartete Meldungen und erkennt einen Abbruch', () => {
  const { children, lyceum, signIn } = setup();
  signIn();
  for (const message of [null, { state: 'reading', password: 'x' }, { ...read(), grades: [7.5] }]) children[0].emit('message', message);
  expect(lyceum.status('a')).toEqual({ state: 'signing_in' });
  children[0].emit('exit', 1);
  expect(lyceum.status('a')).toEqual({ state: 'failed', reason: 'stopped' });
});

it('macht nach drei falschen Passwörtern eine Pause und versucht nie von selbst', () => {
  const { children, launch, lyceum, signIn } = setup();
  for (let index = 0; index < 3; index += 1) {
    signIn();
    children[index].emit('message', { state: 'failed', reason: 'rejected' });
    expect(lyceum.status('a')).toEqual({ state: 'failed', reason: 'rejected' });
  }
  expect(() => signIn()).toThrow(expect.objectContaining({ status: 429, code: 'PORTAL_PAUSED' }));
  expect(launch).toHaveBeenCalledTimes(3);
  vi.advanceTimersByTime(minutes(16));
  expect(launch).toHaveBeenCalledTimes(3);
  expect(signIn()).toEqual({ state: 'signing_in' });
});

it('zählt jeden Versuch vor dem Absenden, auch abgebrochene und über Konten hinweg', () => {
  const { children, launch, lyceum } = setup();
  const attempt = (owner: string, username: string) => lyceum.signIn(owner, { username, password: 'x' }, () => true);
  for (const owner of ['a', 'b', 'c']) { attempt(owner, 'Ana.Teste'); lyceum.cancel(owner); }
  expect(() => attempt('d', ' ana.teste ')).toThrow(expect.objectContaining({ code: 'PORTAL_PAUSED' }));
  expect(launch).toHaveBeenCalledTimes(3);
  for (let index = 0; index < 3; index += 1) { attempt('e', `login-${index}`); lyceum.cancel('e'); }
  expect(() => attempt('e', 'login-9')).toThrow(expect.objectContaining({ code: 'PORTAL_PAUSED' }));
  // A right password gives the attempt back.
  for (let index = 0; index < 5; index += 1) {
    attempt('f', 'richtig');
    children.at(-1)!.emit('message', { state: 'reading' });
    lyceum.cancel('f');
  }
  expect(launch).toHaveBeenCalledTimes(11);
});
