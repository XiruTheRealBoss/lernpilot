import { fork, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import type { PortalConnection, PortalSignIn } from '../../src/shared/contracts/portal-import.ts';
import { ApiError } from '../errors.ts';

const readerMessage = z.discriminatedUnion('state', [
  z.strictObject({ state: z.enum(['signing_in', 'reading']) }),
  z.strictObject({ state: z.literal('read'), grades: z.number().int().min(0), undated: z.number().int().min(0),
    seconds: z.number().min(0).nullable(), changed: z.boolean() }),
  z.strictObject({ state: z.literal('failed'),
    reason: z.enum(['browser', 'portal', 'rejected', 'blocked', 'not_signed_in', 'expired', 'no_report', 'no_grades', 'database']) }),
]);
export type ReaderMessage = z.infer<typeof readerMessage>;
export const readerCommand = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('sign-in'), username: z.string(), password: z.string() }),
  z.strictObject({ type: z.literal('read'), dates: z.boolean() }),
  z.strictObject({ type: z.literal('stop') }),
]);
export type ReaderCommand = z.infer<typeof readerCommand>;

export interface LyceumConnection {
  status(owner: string): PortalConnection;
  /** alive: whether the LernPilot session that signed in still exists. */
  signIn(owner: string, credentials: PortalSignIn, alive: () => boolean): PortalConnection;
  refresh(owner: string, dates: boolean): PortalConnection;
  cancel(owner: string): PortalConnection;
  close(): void;
}
interface Run { status: PortalConnection; child: ChildProcess; alive: () => boolean; checkedAt: number; open: boolean }

const launchReader = (owner: string): ChildProcess =>
  fork(fileURLToPath(new URL('../../scripts/read-lyceum.ts', import.meta.url)), [owner], { windowsHide: true });
const MAX_OPEN = 5;
/** Wrong passwords per account before a pause, so that the school does not lock the student out. */
const MAX_REJECTED = 3;
const PAUSE = 15 * 60_000;

/**
 * One separate program per account holds the open portal session. The password passes through once and is
 * not kept here. This side knows only the progress, never a grade or a database key.
 */
export function createLyceumConnection({ launch = launchReader, killAfter = 5_000, refreshEvery = 15 * 60_000, now = Date.now } = {}): LyceumConnection {
  const idle: PortalConnection = { state: 'idle' };
  const runs = new Map<string, Run>();
  const rejected = new Map<string, number[]>();
  const tell = (child: ChildProcess, command: ReaderCommand) => { if (child.connected) child.send(command, () => undefined); };
  const end = (run: Run) => {
    if (!run.open) return;
    run.open = false;
    // The program closes its browser first. Killing it is only the fallback.
    tell(run.child, { type: 'stop' });
    setTimeout(() => { if (run.child.exitCode === null) run.child.kill(); }, killAfter).unref();
  };
  const cancel = (owner: string) => {
    const run = runs.get(owner);
    if (run) end(run);
    runs.delete(owner);
    return idle;
  };
  const read = (run: Run, dates: boolean) => {
    if (run.open && run.status.state === 'connected') { run.status = { state: 'reading' }; tell(run.child, { type: 'read', dates }); }
    return run.status;
  };
  const watch = setInterval(() => {
    for (const [owner, run] of runs) {
      if (!run.alive()) cancel(owner);
      else if (now() - run.checkedAt >= refreshEvery) read(run, false);
    }
  }, Math.min(refreshEvery, 15_000));
  watch.unref();

  return {
    status: owner => runs.get(owner)?.status ?? idle,
    signIn(owner, { username, password }, alive) {
      const recent = (rejected.get(owner) ?? []).filter(at => now() - at < PAUSE);
      if (recent.length >= MAX_REJECTED) throw new ApiError(429, 'PORTAL_PAUSED', 'Muitas tentativas com login errado. Espere 15 minutos.');
      const previous = runs.get(owner);
      if (previous?.open && previous.status.state !== 'connected') return previous.status;
      cancel(owner);
      if ([...runs.values()].filter(run => run.open).length >= MAX_OPEN) throw new ApiError(409, 'PORTAL_BUSY', 'Há muitas conexões abertas com o portal. Tente de novo daqui a pouco.');
      const child = launch(owner);
      const run: Run = { status: { state: 'signing_in' }, child, alive, checkedAt: now(), open: true };
      let changedAt = new Date(now()).toISOString();
      runs.set(owner, run);
      const ended = () => { if (run.open) { run.open = false; run.status = { state: 'failed', reason: 'stopped' }; } };
      child.on('message', message => {
        const parsed = readerMessage.safeParse(message);
        if (!parsed.success || !run.open) return;
        const next = parsed.data;
        if (next.state === 'read') {
          run.checkedAt = now();
          const checkedAt = new Date(run.checkedAt).toISOString();
          if (next.changed) changedAt = checkedAt;
          run.status = { state: 'connected', grades: next.grades, undated: next.undated, seconds: next.seconds, checkedAt, changedAt };
        } else if (next.state === 'failed') {
          if (next.reason === 'rejected') rejected.set(owner, [...recent, now()]);
          run.status = next;
          end(run);
        } else run.status = next;
      });
      child.on('error', ended);
      child.on('exit', ended);
      tell(child, { type: 'sign-in', username, password });
      return run.status;
    },
    refresh(owner, dates) {
      const run = runs.get(owner);
      if (!run?.open) throw new ApiError(409, 'PORTAL_SIGNED_OUT', 'Conecte o portal primeiro.');
      return read(run, dates);
    },
    cancel,
    close() { clearInterval(watch); for (const owner of [...runs.keys()]) cancel(owner); },
  };
}
