import { scryptSync } from 'node:crypto';
import type { Browser, BrowserContext, Locator, Request, Response } from '@playwright/test';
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
/** Largest answer that is read. A whole school year of grades is far smaller. */
const MAX_ANSWER = 5_000_000;
const MAX_PACKED = 200_000;

/**
 * Whose data an address of the portal carries: ".../alunos/<code>/...", ".../aluno/<code>/..." or
 * ".../alunos/codPessoa/<person>/codAluno/<code>/...". Null when it names nobody, or more than one.
 */
export function studentIn(pathname: string): string | null {
  // The portal itself lives under "/aluno/". A code is always followed by what is asked about it: the last part is never one.
  const asked = /\/apix\/(.*)$/.exec(pathname)?.[1];
  if (!asked) return null;
  const parts = asked.split('/');
  const named = parts.flatMap((part, index) => /^(?:alunos?|codAluno)$/i.test(part) ? [index + 2 < parts.length ? parts[index + 1]! : ''] : [])
    .filter(code => !/^(?:codPessoa|codAluno|pessoas?|user)$/i.test(code));
  if (!named[0] || new Set(named).size !== 1) return null;
  try { const code = decodeURIComponent(named[0]); return code.length <= 60 ? code : null; } catch { return null; }
}

export function isReadable(portal: string, method: string, address: string): boolean {
  const url = new URL(address);
  const base = new URL(portal);
  return method === 'GET' && url.origin === base.origin && url.pathname.startsWith(base.pathname)
    && (REPORT.test(url.pathname) || EVALUATIONS.test(url.pathname));
}

/** Names of the fields without any value, to compare the real format with our assumption. */
export function fieldNames(value: unknown, depth = 0): unknown {
  if (Array.isArray(value)) return value.length ? [fieldNames(value[0], depth + 1)] : [];
  if (isObject(value)) return depth > 6 ? '…' : Object.fromEntries(Object.entries(value).map(([key, item]) => [/^[A-Za-z_]{1,40}\d?$/.test(key) ? key : '#', fieldNames(item, depth + 1)]));
  return value === null ? 'null' : typeof value;
}

/** Address of a data request without host, query or any identifier. Null for everything else. */
export function maskedPath(portal: string, method: string, address: string): string | null {
  const url = new URL(address);
  const base = new URL(portal);
  if (method !== 'GET' || url.origin !== base.origin || !url.pathname.startsWith(`${base.pathname}apix/`)) return null;
  // What follows a person's own address may be a login made of letters only.
  return url.pathname.slice(base.pathname.length).split('/')
    .map((part, index, all) => /^[A-Za-z-]{1,40}$/.test(part) && !/^(?:\w*alunos?|pessoas?|usuarios?|users?|login|matricula|cod\w+)$/i.test(all[index - 1] ?? '') ? part : '#').join('/');
}

/** Keeps what the portal itself sent to the student's window, in memory only. */
export class LyceumCapture {
  /** The school year, as the addresses of the lists of tests name it. */
  year: number | null = null;
  private reports: { student: string | null; body: unknown }[] = [];
  /** By student and subject: two students of one login can have the same subject. */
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
    const student = studentIn(pathname);
    if (evaluation) { this.year = Number(/\/ano\/(20\d\d)\//.exec(pathname)?.[1]) || this.year; if (student) this.evaluations.set(JSON.stringify([student, decodeURIComponent(evaluation[1])]), rows(body)); }
    else if (REPORT.test(pathname)) this.reports.push({ student, body });
  }
  hasReport(): boolean { return this.report() !== null; }
  /** Several requests look like a report card. The newest one that lists the most tests is used. */
  private best() {
    const tests = (body: unknown) => rows(body).reduce((sum, row) => sum + (row.nomeDisciplina ? rows(row.provas).length : 0), 0);
    // Report cards of two students in one window: nobody can tell which one was meant.
    if (new Set(this.reports.filter(item => tests(item.body) > 0).map(item => item.student)).size > 1) return null;
    return this.reports.reduce<{ student: string | null; body: unknown } | null>((best, item) =>
      tests(item.body) > 0 && tests(item.body) >= tests(best?.body) ? item : best, null);
  }
  /** Whose report card it is: the code in its own address. One portal login can hold several students. */
  student(): string | null { return this.best()?.student ?? null; }
  report(): LyceumReport | null {
    const best = this.best();
    if (!best) return null;
    const { body: boletim, student } = best;
    const provas = rows(boletim).flatMap(row => {
      const items = this.evaluations.get(JSON.stringify([student, String(row.codDisciplina ?? rows(row.provas)[0]?.codDisciplina ?? '')]));
      return items ? [{ subject: String(row.nomeDisciplina), items }] : [];
    });
    return { boletim, provas };
  }
  /** For the next reading. The lists of tests are kept: they only carry dates and scales. */
  next(startedAt: number): LyceumCapture {
    const fresh = new LyceumCapture();
    fresh.evaluations = new Map(this.evaluations);
    fresh.signedInAt = startedAt;
    fresh.year = this.year;
    return fresh;
  }
  get evaluatedSubjects(): number { return this.evaluations.size; }
  structure() {
    return { reports: this.reports.map(({ body }) => fieldNames(body)), evaluations: fieldNames([...this.evaluations.values()][0] ?? []) };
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
        return visible && parts.some(part => part.length <= 60 && wantedText.test(part)) && !forbiddenText.test(parts.join(' '))
          && !/imprimir|print/i.test(element.getAttribute('ng-click') ?? element.getAttribute('onclick') ?? '') ? [index] : [];
      });
    }, [wanted.source, FORBIDDEN.source]).catch(() => []);
    found.push(...matches.map(index => all.nth(index)));
  }
  return found;
}

/** Which school words the controls use, to adapt the search. Only these words and the code's own names, never the text itself. */
async function describeControls(context: BrowserContext): Promise<string[]> {
  const names = await Promise.all(context.pages().flatMap(page => page.frames()).map(frame => frame.locator(CONTROLS).evaluateAll(elements =>
    elements.map(element => [...new Set([element.textContent, element.getAttribute('title'), element.getAttribute('aria-label')].join(' ')
      .toLowerCase().match(/avalia|prova|nota|boletim|calend|detalh|disciplina/g) ?? []), /^[\w.$]+/.exec(element.getAttribute('ng-click') ?? '')?.[0]]
      .filter(Boolean).join(' | ')).filter(label => label && !/\d/.test(label))).catch(() => [])));
  return [...new Set(names.flat())].slice(0, 40);
}

/** The portal's own address of the whole report card (its neighbour "notas" shows only the latest grades), below the area it opened after the sign-in. */
async function openReportPage(context: BrowserContext): Promise<void> {
  await context.pages()[0]?.evaluate(() => {
    const area = /^#\/([a-z]+)(?:\/|$)/i.exec(location.hash)?.[1];
    if (area && area !== 'login') location.hash = `#/${area}/boletim/notas-e-faltas`;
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

export type LyceumFailureReason = 'portal' | 'rejected' | 'blocked' | 'not_signed_in' | 'expired' | 'no_report';
/** Carries only the reason. Browser errors can quote what was typed, so they never leave this file. */
export class LyceumFailure extends Error {
  readonly reason: LyceumFailureReason;
  /** Where it stopped, for the log. */
  readonly step: string;
  constructor(reason: LyceumFailureReason, step = '') { super(reason); this.name = 'LyceumFailure'; this.reason = reason; this.step = step; }
}
export interface LyceumCredentials { username: string; password: string }
export interface LyceumOptionsForWindow { portal?: string; /** In ms, shorter in tests. */ signInTime?: number; readTime?: number }
export interface LyceumWindow {
  /** What the portal sent so far. Never contains the sign-in. */
  capture(): LyceumCapture;
  signIn(credentials: LyceumCredentials): Promise<void>;
  /** Reads the report card. A later call loads it again with the same portal session. */
  read(dates?: boolean): Promise<LyceumCapture>;
  close(): Promise<void>;
}

/** Any status the portal answers to the submitted form with, as a reason the student understands. */
function refusal(status: number): LyceumFailureReason | null {
  if (status < 400) return null;
  if (status === 403 || status === 429) return 'blocked';
  return status >= 500 ? 'portal' : 'rejected';
}

/**
 * The real portal page in a private browser window without a profile. The password is typed once into the
 * portal's own form and is not kept. Protection such as a captcha is respected: the sign-in then ends.
 */
export async function openLyceum(browser: Browser, { portal = LYCEUM_PORTAL, signInTime = 25_000, readTime = 45_000 }: LyceumOptionsForWindow = {}): Promise<LyceumWindow> {
  const home = new URL(portal);
  let capture = new LyceumCapture();
  let refused: LyceumFailureReason | null = null;
  const context = await browser.newContext({ viewport: { width: 1200, height: 760 }, acceptDownloads: false, serviceWorkers: 'block' });
  // The page that sees the password talks to the portal and to nobody else.
  // Once signed in it is only read: nothing is answered, sent or changed there, whatever a click sets off.
  await context.route(() => true, route => {
    const request = route.request();
    const reads = ['GET', 'HEAD'].includes(request.method());
    if (new URL(request.url()).origin !== home.origin || (capture.signedInAt !== null && !reads)) return route.abort();
    if (reads) return route.continue();
    // The browser follows a redirect without asking this rule again, and these two would send the password once more.
    return route.fetch({ maxRedirects: 0 }).then(response => {
      const to = response.headers().location;
      if (!to || (new URL(to, request.url()).origin === home.origin && ![307, 308].includes(response.status()))) return route.fulfill({ response });
      refused ??= 'portal';
      return route.abort();
    }).catch(() => route.abort().catch(() => undefined));
  });
  // A direct connection between browsers would pass by both rules.
  await context.addInitScript(() => { for (const name of ['RTCPeerConnection', 'webkitRTCPeerConnection']) Reflect.deleteProperty(window, name); });
  await context.routeWebSocket(url => url.host !== home.host, socket => { void socket.close(); });
  const page = await context.newPage();
  let submitted = false;
  // No data of the portal counts as "signed in" before the sign-in form got its answer.
  let accepted = false;
  const asking = new Set<Request>();
  context.on('request', request => { if (submitted && capture.signedInAt === null && request.method() === 'POST' && new URL(request.url()).origin === home.origin) asking.add(request); });
  context.on('requestfailed', request => asking.delete(request));
  const pending = new Set<Promise<void>>();
  const listen = async (response: Response, target: LyceumCapture) => {
    const method = response.request().method();
    if (asking.delete(response.request())) {
      const no = refusal(response.status());
      refused ??= no;
      accepted ||= !no;
    }
    const path = maskedPath(portal, method, response.url());
    if (path) target.paths.add(path);
    if (accepted && path && SIGNED_IN.test(path) && response.ok()) target.signedInAt ??= Date.now();
    if (!response.ok() || !isReadable(portal, method, response.url())) return;
    if (Number(response.headers()['content-length'] ?? 0) > MAX_ANSWER) return;
    try {
      // A small compressed answer can grow to a thousand times its size.
      if (response.headers()['content-encoding'] && (await response.request().sizes()).responseBodySize > MAX_PACKED) return;
      const body = await response.body();
      if (body.length <= MAX_ANSWER) target.add(response.url(), JSON.parse(body.toString('utf8')));
    } catch { /* Not JSON, or the window was closed. */ }
  };
  context.on('response', response => {
    const reading = listen(response, capture);
    pending.add(reading);
    void reading.finally(() => pending.delete(reading));
  });
  const atSignIn = () => /^#\/login\b/.test(new URL(page.url()).hash);
  const captcha = () => page.locator('iframe[src*="captcha"][title*="challenge" i], iframe[src*="hcaptcha"]').first().isVisible().catch(() => false);

  return {
    capture: () => capture,
    async signIn({ username, password }) {
      const user = page.locator('#username');
      try {
        await page.goto(portal, { timeout: 30_000 });
        await user.waitFor({ timeout: 15_000 });
      } catch { throw new LyceumFailure('portal', 'open'); }
      // Typed only into the portal's own page, never into a page it was redirected to.
      const here = new URL(page.url());
      if (here.origin !== home.origin || !here.pathname.startsWith(home.pathname)) throw new LyceumFailure('portal', 'redirected');
      try {
        await user.fill(username, { timeout: 5000 });
        await page.locator('#password').fill(password, { timeout: 5000 });
        submitted = true;
        // The portal uses the same id again for a link to another kind of sign-in.
        await page.locator('button#button-login').click({ timeout: 5000 });
      } catch { throw new LyceumFailure('portal', 'form'); }
      const deadline = Date.now() + signInTime;
      // A page that hangs never answers the question about the captcha, so that one has its own limit.
      while (capture.signedInAt === null || asking.size) {
        if (refused) throw new LyceumFailure(refused, 'answer');
        if (await Promise.race([captcha(), pause(3000).then(() => false)])) throw new LyceumFailure('blocked');
        if (Date.now() > deadline || page.isClosed()) throw new LyceumFailure('not_signed_in');
        await pause(150);
      }
      if (refused) throw new LyceumFailure(refused, 'answer');
    },
    async read(dates = false) {
      const started = Date.now();
      const again = capture.hasReport();
      if (again) {
        capture = capture.next(started);
        // Leaving the page and coming back makes the portal load the report card again.
        await page.evaluate(() => { location.hash = location.hash.replace(/^#\/([a-z]+)\/.*$/i, '#/$1/boletim/notas'); }).catch(() => undefined);
      }
      let direct = false;
      let clicks = 0;
      let clicked = started;
      while (!capture.hasReport()) {
        const now = Date.now();
        if (page.isClosed()) throw new LyceumFailure('expired');
        if (again && atSignIn()) throw new LyceumFailure('expired');
        if (now - started > readTime) {
          capture.controls = await describeControls(context);
          throw new LyceumFailure('no_report', new URL(page.url()).hash.split('?')[0].split('/').map(part => /^#?[a-z-]{0,30}$/.test(part) ? part : '#').join('/'));
        }
        // The portal sends the report card only after its page was opened.
        if (!direct && now - started > 700) {
          direct = true;
          clicked = now;
          await openReportPage(context);
        } else if (clicks < 4 && now - clicked > 5000) {
          const [tab] = await find(context, /^notas e faltas\b/i);
          const [menu] = tab ? [tab] : await find(context, /^boletim\b/i);
          if (menu && await menu.click({ timeout: 2000 }).then(() => true, () => false)) { clicks += 1; clicked = Date.now(); }
        }
        await pause(200);
      }
      // The portal may send more than one version; the most complete one is used.
      await pause(1000);
      if (dates) await openEvaluations(context, capture, Date.now() + 60_000);
      if (dates && !capture.evaluatedSubjects) capture.controls = await describeControls(context);
      await Promise.race([Promise.all(pending), pause(5000)]);
      capture.seconds = Math.round((Date.now() - (capture.signedInAt ?? started)) / 100) / 10;
      return capture;
    },
    close: () => context.close().catch(() => undefined),
  };
}

/** Browser start options: no other host even gets an address. */
export const onlyPortal = (portal = LYCEUM_PORTAL) => [`--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE ${new URL(portal).hostname}`];

/** The same student of the portal always gives the same name to the same account, and the code cannot be read from it. */
export const connectionName = (owner: string, student: string) =>
  `lyceum-${scryptSync(student.toLowerCase(), `lernpilot:${owner}`, 12).toString('hex')}`;
/** Enough for the student to recognise the own code, too little to use it. */
export const maskedStudent = (student: string) => `•••${student.slice(student.length < 6 ? -1 : -3)}`;

/** Without a year from the portal: in January, before the classes, it still shows the report card of the year that ended. */
export const schoolYear = (now: Date) => now.getFullYear() - (now.getMonth() === 0 ? 1 : 0);

/** Calendar halves: the portal gives no dates. The student can connect them to own periods in the preview. */
export const localReadingOptions = (connection: string, year: number, now: Date): LyceumOptions => ({
  connection, revision: Math.floor(now.getTime() / 1000), scale: { min: 0, max: 10 },
  periods: [
    { code: '1', id: `${year}-1`, name: `1º Semestre ${year}`, startsOn: `${year}-01-01`, endsOn: `${year}-06-30` },
    { code: '2', id: `${year}-2`, name: `2º Semestre ${year}`, startsOn: `${year}-07-01`, endsOn: `${year}-12-31` },
  ],
});
