import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { sessionFile } from '../../server/session-file.ts';
import { SESSION_COOKIE, SessionStore } from '../../server/sessions.ts';

const minute = 60_000;
const ana = { id: '6f1c1f0e-5d0e-4f43-9f0e-0a1b2c3d4e5f', email: 'ana@example.test' };
let folder: string; let path: string; let time: number; let warnings: string[];
beforeEach(() => { folder = mkdtempSync(join(tmpdir(), 'lp-sessions-')); path = join(folder, 'inner', 'sessions.json'); time = 1_000_000_000; warnings = []; });
afterEach(() => rmSync(folder, { recursive: true, force: true }));

/** A server that starts now. The one before simply stops existing, as in a crash. */
const start = () => new SessionStore(() => time, 100, sessionFile(path, text => warnings.push(text)));
const open = (store: SessionStore, user = ana) => {
  const { cookieValue, session } = store.create({ browser: 'chrome', system: 'chromeos' });
  store.keep(session, { accessToken: 'secret-access', refreshToken: 'secret-refresh', expiresAt: time + 60 * minute, user });
  return { cookie: `${SESSION_COOKIE}=${cookieValue}`, cookieValue, session };
};

it('brings a sign-in back with its cookie, CSRF code, device and tokens', () => {
  const { cookie, session } = open(start());
  const back = start().read(cookie)!;
  expect(back).toMatchObject({ id: session.id, csrfToken: session.csrfToken, device: session.device, createdAt: session.createdAt, provider: session.provider });
});

it('brings back an account that is waiting for the terms or was stopped by a guardian', () => {
  for (const more of [{ mustAccept: true }, { paused: true }] as const) {
    const { cookie } = open(start(), { ...ana, ...more });
    expect(start().read(cookie)?.provider?.user).toEqual({ ...ana, ...more });
  }
});

it('keeps nothing readable in the file, and only for this user of the computer', () => {
  const { cookieValue, session } = open(start());
  const text = readFileSync(path, 'utf8');
  for (const secret of ['secret-access', 'secret-refresh', ana.email, ana.id, session.csrfToken, cookieValue]) expect(text).not.toContain(secret);
  if (process.platform !== 'win32') expect(statSync(path).mode & 0o777).toBe(0o600);
  expect(readdirSync(join(folder, 'inner'))).toEqual(['sessions.json']);
});

it('keeps both time limits over a restart', () => {
  let store = start();
  const idle = open(store);
  time += 29 * minute;
  store = start();
  expect(store.read(idle.cookie)).toBeDefined();
  time += minute;
  expect(start().read(idle.cookie)).toBeUndefined();

  store = start();
  const busy = open(store);
  for (let hour = 0; hour < 8 * 3 - 1; hour++) { time += 20 * minute; store = start(); store.touch(store.read(busy.cookie)!); }
  time += 20 * minute; // eight hours since the sign-in, in use all along
  expect(start().read(busy.cookie)).toBeUndefined();
});

it('saves the last use at most once a minute, so that a crash ends a session earlier and never later', () => {
  const store = start();
  const { cookie, session } = open(store);
  time += minute / 2; store.touch(session);
  expect(start().read(cookie)!.touchedAt).toBe(session.createdAt);
  time += minute / 2; store.touch(session);
  expect(start().read(cookie)!.touchedAt).toBe(time);
});

it('does not bring back who signed out, was signed out elsewhere, or lost the account', () => {
  const first = start();
  const [here, there, gone, stranger] = [open(first), open(first), open(first), open(first, { id: 'b', email: 'b@example.test' })];
  first.remove(gone.session);
  const second = start();
  const current = second.read(here.cookie)!;
  expect(second.listAccount(ana.id, current).map(item => item.current).sort()).toEqual([false, true]);
  expect(second.endOthers(ana.id, current).map(item => [item.id, item.provider])).toEqual([[there.session.id, undefined]]); // its browser was not back yet
  const third = start();
  expect([here, there, gone, stranger].map(item => !!third.read(item.cookie))).toEqual([true, false, false, true]);
  start().removeAccount(ana.id);
  expect([here, stranger].map(item => !!start().read(item.cookie))).toEqual([false, true]);
});

it('does not save visitors, and forgets in the file what is over', () => {
  const store = start();
  store.create();
  open(store);
  time += 31 * minute;
  store.prune();
  expect(JSON.parse(readFileSync(path, 'utf8')).sessions).toEqual([]);
});

it('refuses a changed entry, a date to come and a broken file, and starts all the same', () => {
  const { cookie } = open(start());
  const original = JSON.parse(readFileSync(path, 'utf8'));
  const change = (fields: object) => writeFileSync(path, JSON.stringify({ ...original, sessions: [{ ...original.sessions[0], ...fields }] }));
  change({ createdAt: time - 1 }); expect(start().read(cookie)).toBeUndefined();
  change({ touchedAt: time + 1 }); expect(start().read(cookie)).toBeUndefined();
  change({ owner: 'a'.repeat(64) }); expect(start().read(cookie)).toBeUndefined();
  change({}); expect(start().read(cookie)).toBeDefined();
  expect(warnings).toEqual([]);
  writeFileSync(path, '{"version":1,'); expect(start().read(cookie)).toBeUndefined();
  expect(warnings).toHaveLength(1);
});

it('deletes the old file when it cannot save, so that nobody who signed out comes back', () => {
  const store = start();
  const [left, here] = [open(store), open(store)];
  mkdirSync(join(`${path}.next`, 'in-the-way'), { recursive: true });
  store.remove(left.session);
  expect(existsSync(path)).toBe(false);
  expect(store.isActive(here.session)).toBe(true); // the running server goes on
  expect(warnings[0]).toMatch(/nicht gespeichert/);
  expect(warnings.join()).not.toContain(folder);
  rmSync(`${path}.next`, { recursive: true });
  time += 2 * minute; store.touch(here.session); // and saves again as soon as it can
  expect([left, here].map(item => !!start().read(item.cookie))).toEqual([false, true]);
});
