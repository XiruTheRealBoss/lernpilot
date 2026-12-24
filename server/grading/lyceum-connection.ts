import { fork, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { portalConnection, type PortalConnection } from '../../src/shared/contracts/portal-import.ts';
import { ApiError } from '../errors.ts';

const readerMessage = z.discriminatedUnion('state', [
  z.strictObject({ state: z.enum(['waiting', 'reading', 'help']) }),
  z.strictObject({ state: z.literal('done'), grades: z.number().int().min(0), undated: z.number().int().min(0), seconds: z.number().min(0).nullable() }),
  z.strictObject({ state: z.literal('failed'), reason: z.enum(['browser', 'portal', 'not_signed_in', 'no_report', 'no_grades', 'database']) }),
]);
export type ReaderMessage = z.infer<typeof readerMessage>;

export interface LyceumConnection {
  status(owner: string): PortalConnection;
  start(owner: string, dates: boolean): PortalConnection;
  cancel(owner: string): PortalConnection;
  close(): void;
}

const launchReader = (owner: string, dates: boolean): ChildProcess =>
  fork(fileURLToPath(new URL('../../scripts/read-lyceum.ts', import.meta.url)), [owner, dates ? 'dates' : 'grades'], { windowsHide: true });

const running = (state: PortalConnection['state']) => state === 'waiting' || state === 'reading' || state === 'help';

/** One portal window at a time. This side knows only the progress, never a password, a grade or a database key. */
export function createLyceumConnection(launch = launchReader, killAfter = 5_000): LyceumConnection {
  const idle: PortalConnection = { state: 'idle' };
  let current: { owner: string; status: PortalConnection; child: ChildProcess } | undefined;
  const status = (owner: string) => current?.owner === owner ? current.status : idle;
  const stop = (child: ChildProcess) => {
    // The reader closes its browser window first. Killing it is only the fallback.
    if (child.connected) child.send('stop', () => undefined);
    setTimeout(() => { if (child.exitCode === null) child.kill(); }, killAfter).unref();
  };
  return {
    status,
    start(owner, dates) {
      if (current && running(current.status.state)) {
        if (current.owner === owner) return current.status;
        throw new ApiError(409, 'PORTAL_BUSY', 'Für ein anderes Konto ist bereits ein Portalfenster offen.');
      }
      const child = launch(owner, dates);
      const run = { owner, status: portalConnection.parse({ state: 'waiting' }), child };
      current = run;
      const ended = () => { if (running(run.status.state)) run.status = { state: 'failed', reason: 'stopped' }; };
      child.on('message', message => {
        const parsed = readerMessage.safeParse(message);
        if (parsed.success && running(run.status.state)) run.status = parsed.data;
      });
      child.on('error', ended);
      child.on('exit', ended);
      return run.status;
    },
    cancel(owner) {
      if (current?.owner === owner) {
        if (running(current.status.state)) stop(current.child);
        current = undefined;
      }
      return idle;
    },
    close() { if (current && running(current.status.state)) stop(current.child); current = undefined; },
  };
}
