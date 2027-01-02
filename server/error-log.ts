import { appendFileSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import { ApiError } from './errors.ts';
import { crashReport } from '../src/shared/contracts/crash.ts';

/** A fault of the server. `place` is a file of the project, never a path of the computer. */
const serverFault = z.strictObject({
  kind: z.enum(['request', 'process']), area: z.string().max(80), name: z.string().regex(/^[A-Z_a-z]{1,40}$/),
  places: z.array(z.string().regex(/^(?:server|src|scripts)\/[\w./-]{1,100}:\d{1,7}:\d{1,7}$/)).max(5),
});
export type ServerFault = z.infer<typeof serverFault>;
export type Fault = ServerFault | z.infer<typeof crashReport>;
const savedFault = z.union([serverFault.extend({ at: z.iso.datetime() }), crashReport.extend({ at: z.iso.datetime() })]);
export type SavedFault = z.infer<typeof savedFault>;

/** Without the message: what a database or a parser writes there may quote names, grades or addresses. */
export function describeFault(kind: ServerFault['kind'], area: string, error: unknown): ServerFault {
  const name = error instanceof ApiError ? error.code : error instanceof Error && /^[A-Za-z]{1,40}$/.test(error.name) ? error.name : 'Error';
  const places = (error instanceof Error ? error.stack ?? '' : '').split('\n').filter(line => /^\s+at /.test(line))
    .flatMap(line => /[\\/]((?:server|src|scripts)[\\/](?:[\w.-]+[\\/])*[\w.-]+\.ts:\d+:\d+)\)?$/.exec(line.trim())?.[1].replaceAll('\\', '/') ?? []).slice(0, 5);
  return { kind, area, name, places };
}

export const errorLogFile = (port: number, env: NodeJS.ProcessEnv = process.env) => env.LERNPILOT_ERROR_LOG || join(homedir(), '.lernpilot', `errors-${port}.jsonl`);
const KEPT = 14 * 86_400_000;
const MAX_BYTES = 1024 * 1024;

export function readErrorLog(path: string, now = new Date()): SavedFault[] {
  let text: string;
  try { text = readFileSync(path, 'utf8'); } catch { return []; }
  return text.split('\n').flatMap(line => {
    try { const fault = savedFault.parse(JSON.parse(line)); return now.getTime() - Date.parse(fault.at) < KEPT ? [fault] : []; } catch { return []; }
  });
}

/** Writes a line for each fault. It must never break the answer to a request. */
export function createErrorLog(path: string, now: () => Date = () => new Date()) {
  const rewrite = (faults: SavedFault[]) => {
    writeFileSync(`${path}.next`, faults.map(fault => `${JSON.stringify(fault)}\n`).join(''), { mode: 0o600 });
    renameSync(`${path}.next`, path);
  };
  return {
    /** Drops what is older than 14 days. */
    prune(): void {
      try { statSync(path); rewrite(readErrorLog(path, now())); } catch { /* nothing there, or not writable */ }
    },
    add(fault: Fault): void {
      try {
        mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
        const line = `${JSON.stringify(savedFault.parse({ at: now().toISOString(), ...fault }))}\n`;
        appendFileSync(path, line, { mode: 0o600 });
        // The newer half stays, so that a fault in a loop cannot fill the disk.
        if (statSync(path).size > MAX_BYTES) { const all = readErrorLog(path, now()); rewrite(all.slice(Math.floor(all.length / 2))); }
      } catch { /* see above */ }
    },
  };
}

export interface FaultGroup { count: number; last: string; kind: string; area: string; name: string; places: string[] }
/** The same fault at the same place once, with how often, the latest first. */
export function groupFaults(faults: SavedFault[]): FaultGroup[] {
  const groups = new Map<string, FaultGroup>();
  for (const { at, kind, area, name, places } of faults) {
    const key = JSON.stringify([kind, area, name, places[0]]);
    const group = groups.get(key) ?? { count: 0, last: at, kind, area, name, places };
    group.count++;
    if (at >= group.last) Object.assign(group, { last: at, places });
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => b.last.localeCompare(a.last));
}
