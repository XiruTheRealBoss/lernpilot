import { fork, type ChildProcess } from 'node:child_process';
import { createHmac, randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import type { PortalConnection, PortalSignIn } from '../../src/shared/contracts/portal-import.ts';
import { ApiError } from '../errors.ts';

const readerMessage = z.discriminatedUnion('state', [
  z.strictObject({ state: z.enum(['signing_in', 'reading']) }),
  z.strictObject({ state: z.literal('read'), grades: z.number().int().min(0), undated: z.number().int().min(0),
    seconds: z.number().min(0).nullable(), changed: z.boolean(), student: z.string().max(8) }),
  z.strictObject({ state: z.literal('failed'),
    reason: z.enum(['browser', 'portal', 'rejected', 'blocked', 'not_signed_in', 'expired', 'no_report', 'no_grades', 'other_student', 'database', 'stopped']) }),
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
  /** alive: whether the LernPilot session that signed in still exists. begin: asks the database for the number of this reading. */
  signIn(owner: string, credentials: Pick<PortalSignIn, 'username' | 'password'>, alive: () => boolean, begin: () => Promise<string>): Promise<PortalConnection>;
  refresh(owner: string, dates: boolean): PortalConnection;
  cancel(owner: string): PortalConnection;
  /** Ends the readings whose LernPilot session is over. */
  prune(): void;
  close(): void;
}
interface Run { status: PortalConnection; child?: ChildProcess; alive: () => boolean; checkedAt: number; /** Since when the program works on something. */ busySince: number; open: boolean }

export const launchReader = (owner: string, reading: string): ChildProcess =>
  fork(fileURLToPath(new URL('../../scripts/read-lyceum.ts', import.meta.url)), [owner, reading], {
    windowsHide: true,
    // Switched on, these write what is typed into the portal to the log.
    env: { ...process.env, DEBUG: '', NODE_DEBUG: '' },
  });
const MAX_OPEN = 5;
/** Sign-ins per LernPilot account and per school login before a pause, so that the school does not lock the student out. */
const MAX_TRIES = 3;
/** One student has several names at the portal (e-mail, enrolment number, login), so the whole computer has a limit too. */
const MAX_TRIES_HERE = 10;
const HERE = 'this computer';
const PAUSE = 15 * 60_000;
/** A page that hangs never answers the program: no sign-in and no reading takes this long. */
const STUCK = 3 * 60_000;

/**
 * One separate program per account holds the open portal session. The password passes through once and is
 * not kept here. This side knows only the progress, never a grade or a database key.
 */
export function createLyceumConnection({ launch = launchReader, killAfter = 5_000, refreshEvery = 15 * 60_000, now = Date.now } = {}): LyceumConnection {
  const idle: PortalConnection = { state: 'idle' };
  const runs = new Map<string, Run>();
  const tries = new Map<string, number[]>();
  // Known only to this process: no school login is kept.
  const secret = randomBytes(32);
  const tell = (child: ChildProcess | undefined, command: ReaderCommand) => { if (child?.connected) child.send(command, () => undefined); };
  const end = (run: Run) => {
    if (!run.open) return;
    run.open = false;
    const { child } = run;
    if (!child) return;
    // The program closes its browser first. Killing it is only the fallback.
    tell(child, { type: 'stop' });
    setTimeout(() => { if (child.exitCode === null) child.kill(); }, killAfter).unref();
  };
  const cancel = (owner: string) => {
    const run = runs.get(owner);
    if (run) end(run);
    runs.delete(owner);
    return idle;
  };
  const read = (run: Run, dates: boolean) => {
    if (run.open && run.status.state === 'connected') { run.status = { state: 'reading' }; run.busySince = now(); tell(run.child, { type: 'read', dates }); }
    return run.status;
  };
  const prune = () => {
    for (const [owner, run] of runs) {
      if (!run.alive()) cancel(owner);
      else if (run.open && run.child && run.status.state !== 'connected' && now() - run.busySince >= STUCK) { run.status = { state: 'failed', reason: 'portal' }; end(run); }
    }
  };
  const watch = setInterval(() => {
    prune();
    for (const run of runs.values()) if (now() - run.checkedAt >= refreshEvery) read(run, false);
  }, Math.min(refreshEvery, 15_000));
  watch.unref();

  return {
    status: owner => runs.get(owner)?.status ?? idle,
    async signIn(owner, { username, password }, alive, begin) {
      const previous = runs.get(owner);
      if (previous?.open && previous.status.state !== 'connected') return previous.status;
      cancel(owner);
      if ([...runs.values()].filter(run => run.open).length >= MAX_OPEN) throw new ApiError(409, 'PORTAL_BUSY', 'Há muitas conexões abertas com o portal. Tente de novo daqui a pouco.');
      for (const [key, list] of tries) if (list.every(at => now() - at >= PAUSE)) tries.delete(key);
      const keys = [owner, createHmac('sha256', secret).update(username.trim().toLowerCase()).digest('hex'), HERE];
      const recent = (key: string) => (tries.get(key) ?? []).filter(at => now() - at < PAUSE);
      if (keys.some(key => recent(key).length >= (key === HERE ? MAX_TRIES_HERE : MAX_TRIES))) throw new ApiError(429, 'PORTAL_PAUSED', 'Muitas tentativas de entrar no portal. Espere 15 minutos.');
      // Counted before the password leaves: stopping half way gives no free try. Only a right password, or a browser that never opened, gives it back.
      const at = now();
      for (const key of keys) tries.set(key, [...recent(key), at]);
      let counted = true;
      const giveBack = () => {
        if (!counted) return;
        counted = false;
        for (const key of keys) { const list = [...recent(key)]; list.splice(list.indexOf(at), 1); tries.set(key, list); }
      };
      const run: Run = { status: { state: 'signing_in' }, alive, checkedAt: now(), busySince: now(), open: true };
      let changedAt = new Date(now()).toISOString();
      runs.set(owner, run);
      let reading: string;
      try { reading = await begin(); } catch (error) {
        giveBack();
        if (runs.get(owner) === run) cancel(owner);
        throw error;
      }
      // Cancelled, or signed out, while the database was answering: the password goes nowhere.
      if (!run.open || !alive()) { giveBack(); if (runs.get(owner) === run) cancel(owner); return idle; }
      const child = launch(owner, reading);
      run.child = child;
      const ended = () => { if (run.open) { run.open = false; run.status = { state: 'failed', reason: 'stopped' }; } };
      child.on('message', message => {
        const parsed = readerMessage.safeParse(message);
        if (!parsed.success || !run.open) return;
        const next = parsed.data;
        if (next.state === 'read' || next.state === 'reading' || (next.state === 'failed' && next.reason === 'browser')) giveBack();
        if (next.state === 'read') {
          run.checkedAt = now();
          const checkedAt = new Date(run.checkedAt).toISOString();
          if (next.changed) changedAt = checkedAt;
          run.status = { state: 'connected', grades: next.grades, undated: next.undated, seconds: next.seconds, student: next.student, checkedAt, changedAt };
        } else if (next.state === 'failed') {
          run.status = next;
          end(run);
        } else {
          if (next.state !== run.status.state) run.busySince = now();
          run.status = next;
        }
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
    prune,
    close() { clearInterval(watch); for (const owner of [...runs.keys()]) cancel(owner); },
  };
}
