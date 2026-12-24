import type { Browser, BrowserContext, Locator, Response } from '@playwright/test';
import type { LyceumOptions, LyceumReport } from './lyceum-format.ts';

export const LYCEUM_PORTAL = 'https://colegiohumboldt.lyceum.com.br/aluno/';
type Raw = Record<string, unknown>;
const isObject = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value);
const rows = (value: unknown): Raw[] =>
  (Array.isArray(value) ? value : isObject(value) && Array.isArray(value.content) ? value.content : []).filter(isObject);

/** Report card and evaluations only. Sign-in, personal data, notices and attendance are never read. */
const REPORT = /\/(?:boletim|disciplinasBoletim)$/;
/** Only the student's own data proves the sign-in. The sign-in page itself loads other apix data. */
const SIGNED_IN = /^apix\/(?:api\/rest\/alunos|pessoas)\//;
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
  /** Set by the first data the portal sends after the sign-in. */
  signedInAt: number | null = null;
  /** From the sign-in to the end of the reading. */
  seconds: number | null = null;
  /** How many lists of tests were opened for the student. */
  opened = 0;
  /** Names of school-related controls on the page, to find the right one if none was opened. */
  controls: string[] = [];

  add(address: string, body: unknown): void {
    const { pathname } = new URL(address);
    const evaluation = EVALUATIONS.exec(pathname);
    if (evaluation) this.evaluations.set(decodeURIComponent(evaluation[1]), rows(body));
    else if (REPORT.test(pathname)) this.reports.push(body);
  }
  hasReport(): boolean { return this.report() !== null; }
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

const CONTROLS = 'button, a, [role="button"], [ng-click]';
/** Anything that could answer, send or change something is never clicked. */
const FORBIDDEN = /institucional|docente|respond|enviar|salvar|gravar|excluir|remover|solicit|matr[ií]cula|pag(?:ar|amento)|boleto|sair|logout/i;
const pause = (ms: number) => new Promise<void>(resolve => { setTimeout(resolve, ms); });

/** Visible controls whose text or title matches, in every tab and frame of the window. */
async function find(context: BrowserContext, wanted: RegExp): Promise<Locator[]> {
  const found: Locator[] = [];
  for (const frame of context.pages().flatMap(page => page.frames())) {
    const all = frame.locator(CONTROLS);
    const matches = await all.evaluateAll((elements, [wantedSource, forbiddenSource]) => {
      const wantedText = new RegExp(wantedSource, 'i');
      const forbiddenText = new RegExp(forbiddenSource, 'i');
      return elements.flatMap((element, index) => {
        const parts = [element.textContent, element.getAttribute('title'), element.getAttribute('aria-label')]
          .map(part => (part ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean);
        const visible = element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden';
        return visible && parts.some(part => part.length <= 60 && wantedText.test(part)) && !forbiddenText.test(parts.join(' ')) ? [index] : [];
      });
    }, [wanted.source, FORBIDDEN.source]).catch(() => []);
    found.push(...matches.map(index => all.nth(index)));
  }
  return found;
}

/** Names of school-related controls without digits, to adapt the search if the portal uses other words. */
async function describeControls(context: BrowserContext): Promise<string[]> {
  const names = await Promise.all(context.pages().flatMap(page => page.frames()).map(frame => frame.locator(CONTROLS).evaluateAll(elements =>
    elements.map(element => [element.textContent, element.getAttribute('title'), element.getAttribute('aria-label'),
      /^[\w.$]+/.exec(element.getAttribute('ng-click') ?? '')?.[0], element.querySelector('i, span')?.className]
      .map(part => String(part ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean).join(' | '))
      .filter(label => label.length <= 120 && !/\d/.test(label) && /avalia|prova|nota|boletim|calend|detalh|disciplina/i.test(label))).catch(() => [])));
  return [...new Set(names.flat())].slice(0, 40);
}

/** The portal's own address of the report card, below the area it opened after the sign-in. */
async function openReportPage(context: BrowserContext): Promise<void> {
  await context.pages()[0]?.evaluate(() => {
    const area = /^#\/([a-z]+)(?:\/|$)/i.exec(location.hash)?.[1];
    if (area && area !== 'login') location.hash = `#/${area}/boletim/notas`;
  }).catch(() => undefined);
}

/** Opens each subject's list of tests, as the student would. */
async function openEvaluations(context: BrowserContext, capture: LyceumCapture, deadline: number): Promise<void> {
  for (const list of (await find(context, /avalia[cç](?:ão|ao|ões|oes)/i)).slice(0, 40)) {
    if (Date.now() > deadline) return;
    const before = capture.evaluatedSubjects;
    if (await list.click({ timeout: 2000 }).then(() => true, () => false)) capture.opened += 1;
    for (let waited = 0; waited < 1500 && capture.evaluatedSubjects === before; waited += 100) await pause(100);
    const [close] = await find(context, /^(?:fechar|×|x|close)$/i);
    await (close ? close.click({ timeout: 1500 }) : context.pages()[0]?.keyboard.press('Escape'))?.catch(() => undefined);
    await pause(150);
  }
}

/** help: the report card was not found automatically. The student opens it, the reading continues. */
export type WatchState = 'waiting' | 'reading' | 'help';
export interface WatchOptions {
  portal?: string;
  /** Also open the lists of tests, which may carry the dates. Slower. */
  dates?: boolean;
  onState?: (state: WatchState) => void;
  /** Time to sign in, time to find the report card alone, and time after the sign-in, in ms. */
  signInTime?: number; helpAfter?: number; readTime?: number;
}

/**
 * Opens the real portal in its own window. The student signs in there; this code never types and
 * never sees the password. It then opens the report card, listens to it and closes the window.
 */
export async function watchLyceum(browser: Browser, { portal = LYCEUM_PORTAL, dates = false, onState,
  signInTime = 10 * 60_000, helpAfter = 15_000, readTime = 3 * 60_000 }: WatchOptions = {}): Promise<LyceumCapture> {
  const capture = new LyceumCapture();
  const context = await browser.newContext({ viewport: { width: 1200, height: 760 } });
  const pending = new Set<Promise<void>>();
  const listen = async (response: Response) => {
    const path = maskedPath(portal, response.request().method(), response.url());
    if (path) capture.paths.add(path);
    if (path && SIGNED_IN.test(path) && response.ok()) capture.signedInAt ??= Date.now();
    if (!response.ok() || !isReadable(portal, response.request().method(), response.url())) return;
    try { capture.add(response.url(), await response.json()); } catch { /* Not JSON, or the window was closed. */ }
  };
  context.on('response', response => {
    const reading = listen(response);
    pending.add(reading);
    void reading.finally(() => pending.delete(reading));
  });
  const open = () => browser.isConnected() && context.pages().length > 0;
  let state: WatchState | undefined;
  const report = (next: WatchState) => { if (state !== next) { state = next; onState?.(next); } };
  try {
    const page = await context.newPage();
    report('waiting');
    await page.goto(portal).catch((error: unknown) => { if (open()) throw error; });
    const started = Date.now();
    let clicked = 0;
    let clicks = 0;
    let direct = false;
    while (open() && !capture.hasReport()) {
      const now = Date.now();
      if (now > (capture.signedInAt === null ? started + signInTime : capture.signedInAt + readTime)) break;
      // The portal sends the report card only after its page was opened.
      if (!direct && capture.signedInAt !== null && now - capture.signedInAt > 700) {
        direct = true;
        clicked = now;
        await openReportPage(context);
      } else if (clicks < 4 && now - clicked > 5000) {
        const [menu] = await find(context, /^boletim\b/i);
        if (menu && await menu.click({ timeout: 2000 }).then(() => true, () => false)) { clicks += 1; clicked = Date.now(); }
      }
      if (capture.signedInAt !== null) report(now - capture.signedInAt > helpAfter ? 'help' : 'reading');
      await pause(300);
    }
    if (open()) {
      if (capture.hasReport()) {
        report('reading');
        // The portal may send more than one version; the most complete one is used.
        await pause(1000);
        if (dates) await openEvaluations(context, capture, Date.now() + 60_000);
      }
      if (!capture.hasReport() || (dates && !capture.evaluatedSubjects)) capture.controls = await describeControls(context);
    }
    await Promise.all(pending);
    if (capture.signedInAt !== null) capture.seconds = Math.round((Date.now() - capture.signedInAt) / 100) / 10;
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
