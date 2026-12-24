import type { Browser, Response } from '@playwright/test';
import type { LyceumOptions, LyceumReport } from './lyceum-format.ts';

export const LYCEUM_PORTAL = 'https://colegiohumboldt.lyceum.com.br/aluno/';
type Raw = Record<string, unknown>;
const isObject = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value);
const rows = (value: unknown): Raw[] =>
  (Array.isArray(value) ? value : isObject(value) && Array.isArray(value.content) ? value.content : []).filter(isObject);

/** Report card and evaluations only. Sign-in, personal data, notices and attendance are never read. */
const REPORT = /\/(?:boletim|disciplinasBoletim)$/;
const EVALUATIONS = /\/disciplina\/([^/]+)\/.*\/provasBoletim$/;

export function isReadable(portal: string, method: string, address: string): boolean {
  const url = new URL(address);
  const base = new URL(portal);
  return method === 'GET' && url.origin === base.origin && url.pathname.startsWith(base.pathname)
    && (REPORT.test(url.pathname) || EVALUATIONS.test(url.pathname));
}

/** Names of the fields without any value, to compare the real format with our assumption. */
export function fieldNames(value: unknown, depth = 0): unknown {
  if (Array.isArray(value)) return value.length ? [fieldNames(value[0], depth + 1)] : [];
  if (isObject(value)) return depth > 6 ? '…' : Object.fromEntries(Object.entries(value).map(([key, item]) => [key, fieldNames(item, depth + 1)]));
  return value === null ? 'null' : typeof value;
}

/** Address of a data request without host, query or any identifier. Null for everything else. */
export function maskedPath(portal: string, method: string, address: string): string | null {
  const url = new URL(address);
  const base = new URL(portal);
  if (method !== 'GET' || url.origin !== base.origin || !url.pathname.startsWith(`${base.pathname}apix/`)) return null;
  return url.pathname.slice(base.pathname.length).split('/').map(part => /^[A-Za-z-]{1,40}$/.test(part) ? part : '#').join('/');
}

/** Keeps what the portal itself sent to the student's window, in memory only. */
export class LyceumCapture {
  private reports: unknown[] = [];
  private evaluations = new Map<string, Raw[]>();
  /** Masked addresses only, to find out where the portal keeps the test dates. */
  readonly paths = new Set<string>();

  add(address: string, body: unknown): void {
    const { pathname } = new URL(address);
    const evaluation = EVALUATIONS.exec(pathname);
    if (evaluation) this.evaluations.set(decodeURIComponent(evaluation[1]), rows(body));
    else if (REPORT.test(pathname)) this.reports.push(body);
  }
  /** Several requests look like a report card. The newest one that lists the most tests is used. */
  report(): LyceumReport | null {
    const tests = (body: unknown) => rows(body).reduce((sum, row) => sum + (row.nomeDisciplina ? rows(row.provas).length : 0), 0);
    const boletim = this.reports.reduce<unknown>((best, body) => tests(body) > 0 && tests(body) >= tests(best) ? body : best, null);
    if (!boletim) return null;
    const provas = rows(boletim).flatMap(row => {
      const items = this.evaluations.get(String(row.codDisciplina ?? rows(row.provas)[0]?.codDisciplina ?? ''));
      return items ? [{ subject: String(row.nomeDisciplina), items }] : [];
    });
    return { boletim, provas };
  }
  get evaluatedSubjects(): number { return this.evaluations.size; }
  structure() {
    return { reports: this.reports.map(body => fieldNames(body)), evaluations: fieldNames([...this.evaluations.values()][0] ?? []) };
  }
}

/**
 * Opens the real portal in its own window. The student signs in there and opens the report card.
 * This code only listens: it types nothing, clicks nothing and sends no request of its own.
 * It ends when the student closes the window.
 */
export async function watchLyceum(browser: Browser, portal = LYCEUM_PORTAL,
  onRead: () => void = () => undefined, timeout = 15 * 60_000): Promise<LyceumCapture> {
  const capture = new LyceumCapture();
  const context = await browser.newContext({ viewport: { width: 1200, height: 760 } });
  const pending = new Set<Promise<void>>();
  const listen = async (response: Response) => {
    const path = maskedPath(portal, response.request().method(), response.url());
    if (path) capture.paths.add(path);
    if (!response.ok() || !isReadable(portal, response.request().method(), response.url())) return;
    try { capture.add(response.url(), await response.json()); onRead(); } catch { /* Not JSON, or the window was closed. */ }
  };
  context.on('response', response => {
    const reading = listen(response);
    pending.add(reading);
    void reading.finally(() => pending.delete(reading));
  });
  try {
    const page = await context.newPage();
    const closed = page.waitForEvent('close', { timeout });
    closed.catch(() => undefined);
    await page.goto(portal);
    await closed;
    await Promise.all(pending);
    return capture;
  } finally { await context.close().catch(() => undefined); }
}

/** Calendar halves: the portal gives no dates. The student can connect them to own periods in the preview. */
export const localReadingOptions = (year: number, now: Date): LyceumOptions => ({
  connection: 'lyceum-local', revision: Math.floor(now.getTime() / 1000), scale: { min: 0, max: 10 },
  periods: [
    { code: '1', name: `1º Semestre ${year}`, startsOn: `${year}-01-01`, endsOn: `${year}-06-30` },
    { code: '2', name: `2º Semestre ${year}`, startsOn: `${year}-07-01`, endsOn: `${year}-12-31` },
  ],
});
