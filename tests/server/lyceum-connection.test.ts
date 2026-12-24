import { EventEmitter } from 'node:events';
import type { ChildProcess } from 'node:child_process';
import { expect, it, vi } from 'vitest';
import { createLyceumConnection } from '../../server/grading/lyceum-connection.ts';

function setup() {
  const children: (EventEmitter & { send: ReturnType<typeof vi.fn>; kill: ReturnType<typeof vi.fn>; connected: boolean; exitCode: number | null })[] = [];
  const launch = vi.fn((_owner: string, _dates: boolean) => {
    const child = Object.assign(new EventEmitter(), { send: vi.fn(), kill: vi.fn(), connected: true, exitCode: null });
    children.push(child);
    return child as unknown as ChildProcess;
  });
  return { children, launch, lyceum: createLyceumConnection(launch, 0) };
}

it('zeigt den Fortschritt nur dem eigenen Konto und öffnet ein Fenster zur Zeit', () => {
  const { children, launch, lyceum } = setup();
  expect(lyceum.status('a')).toEqual({ state: 'idle' });
  expect(lyceum.start('a', false)).toEqual({ state: 'waiting' });
  lyceum.start('a', true);
  expect(launch.mock.calls).toEqual([['a', false]]);
  expect(() => lyceum.start('b', false)).toThrow(expect.objectContaining({ code: 'PORTAL_BUSY' }));
  children[0].emit('message', { state: 'reading' });
  expect([lyceum.status('a'), lyceum.status('b')]).toEqual([{ state: 'reading' }, { state: 'idle' }]);
  children[0].emit('message', { state: 'done', grades: 4, undated: 2, seconds: 3.1 });
  children[0].emit('exit', 0);
  expect(lyceum.status('a')).toEqual({ state: 'done', grades: 4, undated: 2, seconds: 3.1 });
  expect(lyceum.start('b', false)).toEqual({ state: 'waiting' });
});

it('verwirft unerwartete Meldungen und erkennt einen Abbruch', () => {
  const { children, lyceum } = setup();
  lyceum.start('a', false);
  for (const message of [null, { state: 'reading', password: 'x' }, { state: 'done', grades: [7.5] }]) children[0].emit('message', message);
  expect(lyceum.status('a')).toEqual({ state: 'waiting' });
  children[0].emit('exit', 1);
  expect(lyceum.status('a')).toEqual({ state: 'failed', reason: 'stopped' });
});

it('bricht nur das eigene Fenster ab', async () => {
  const { children, lyceum } = setup();
  lyceum.start('a', false);
  lyceum.cancel('b');
  expect(lyceum.status('a').state).toBe('waiting');
  expect(lyceum.cancel('a')).toEqual({ state: 'idle' });
  expect(children[0].send).toHaveBeenCalledWith('stop', expect.any(Function));
  await vi.waitFor(() => expect(children[0].kill).toHaveBeenCalled());
  children[0].emit('message', { state: 'done', grades: 1, undated: 0, seconds: 1 });
  expect(lyceum.status('a')).toEqual({ state: 'idle' });
});
