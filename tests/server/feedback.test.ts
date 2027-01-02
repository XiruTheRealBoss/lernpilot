import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApiServer } from '../../server/app.ts';
import { createFeedbackStore } from '../../server/feedback-store.ts';
import type { InfrastructureGateway } from '../../server/types.ts';
import type { FeedbackInput } from '../../src/shared/contracts/feedback.ts';

const origin = 'http://127.0.0.1:5173';
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(60, 7)]).toString('base64');
const message: FeedbackInput = { kind: 'problem', page: 'notas', text: 'O botão não responde.' };
let folder: string; let time: Date;
beforeEach(() => { folder = join(mkdtempSync(join(tmpdir(), 'lp-feedback-')), 'box'); time = new Date('2027-01-02T08:00:00Z'); });
afterEach(() => rmSync(join(folder, '..'), { recursive: true, force: true }));

describe('messages to the team over HTTP', () => {
  let server: ReturnType<typeof createApiServer>;
  let base: string;
  let logs: unknown[];
  let clock: number;
  beforeEach(async () => {
    logs = []; clock = time.getTime();
    const user = { id: '00000000-0000-4000-8000-000000000001', email: 'learner@example.test' };
    const session = () => ({ user, accessToken: 'synthetic-access', refreshToken: 'synthetic-refresh', expiresAt: clock / 1000 + 3600 * 24 });
    const gateway = { login: async () => session(), refresh: async () => session(), verify: async () => user, user: async () => user } as unknown as InfrastructureGateway;
    server = createApiServer({ gateway, feedback: createFeedbackStore(folder, () => time).add, frontendOrigin: origin, now: () => clock, logger: entry => logs.push(entry) });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1`;
  });
  afterEach(async () => { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); });
  const post = (path: string, session: { cookie: string; csrf: string }, body: unknown) => fetch(`${base}${path}`, { method: 'POST',
    headers: { Origin: origin, Cookie: session.cookie, 'X-CSRF-Token': session.csrf, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  async function start() { const res = await fetch(`${base}/auth/csrf`); return { cookie: res.headers.get('set-cookie')!.split(';')[0], csrf: (await res.json()).data.csrfToken as string }; }
  async function signIn() {
    const res = await post('/auth/login', await start(), { email: 'learner@example.test', password: 'Synthetic-test-password-12' });
    expect(res.status).toBe(200);
    return { cookie: res.headers.get('set-cookie')!.split(';')[0], csrf: (await res.json()).data.csrfToken as string };
  }

  it('keeps text and picture, and nothing about who wrote them', async () => {
    const response = await post('/feedback', await signIn(), { ...message, image: jpeg });
    expect([response.status, await response.json()]).toEqual([201, { data: { received: true } }]);
    const [saved] = createFeedbackStore(folder).list();
    expect(saved).toMatchObject(message);
    expect(readFileSync(saved.image!).toString('base64')).toBe(jpeg);
    const everything = readdirSync(folder).map(name => name + readFileSync(join(folder, name), 'latin1')).join();
    expect(everything).not.toMatch(/learner|00000000-0000|synthetic/);
    expect(JSON.stringify(logs)).not.toMatch(/botão|learner/);
    if (process.platform !== 'win32') for (const name of readdirSync(folder)) expect(statSync(join(folder, name)).mode & 0o777).toBe(0o600);
  });

  it('takes a picture far above the limit of other requests, but not a huge one', async () => {
    const session = await signIn();
    const of = (bytes: number) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(bytes)]).toString('base64');
    expect((await post('/feedback', session, { ...message, image: of(900_000) })).status).toBe(201);
    expect((await post('/feedback', session, { ...message, image: of(1_060_000) })).status).toBe(400);
    expect((await post('/tasks', session, { title: 'x'.repeat(30_000), dueAt: null })).status).toBe(413);
  });

  it('refuses strangers, a wrong CSRF code, unknown fields and files that are no JPEG', async () => {
    const session = await signIn();
    expect((await post('/feedback', await start(), message)).status).toBe(401);
    expect((await post('/feedback', { ...session, csrf: 'x'.repeat(43) }, message)).status).toBe(403);
    for (const bad of [{ ...message, email: 'learner@example.test' }, { ...message, page: '../etc' }]) expect((await post('/feedback', session, bad)).status).toBe(400);
    expect((await post('/feedback', session, { ...message, image: Buffer.from('<svg onload=alert(1)>').toString('base64') })).status).toBe(400);
    expect(createFeedbackStore(folder).list()).toEqual([]);
  });

  it('allows five messages an hour', async () => {
    const session = await signIn();
    const answers = [];
    for (let n = 0; n < 6; n++) answers.push((await post('/feedback', session, message)).status);
    expect(answers).toEqual([201, 201, 201, 201, 201, 429]);
  });
});

describe('message box', () => {
  it('drops messages with their picture after 90 days and stops at 200', () => {
    const box = createFeedbackStore(folder, () => time);
    box.add({ ...message, image: jpeg });
    time = new Date('2027-04-02T07:59:00Z'); box.prune();
    expect(box.list()).toHaveLength(1);
    time = new Date('2027-04-02T08:00:00Z'); box.prune();
    expect(readdirSync(folder)).toEqual([]);
    for (let n = 0; n < 200; n++) box.add(message);
    expect(() => box.add(message)).toThrow(expect.objectContaining({ status: 503, code: 'FEEDBACK_FULL' }));
  });

  it('removes one message and never anything outside the box', () => {
    const box = createFeedbackStore(folder, () => time);
    box.add({ ...message, image: jpeg }); box.add(message);
    expect(box.remove('../../box')).toBe(false);
    expect(box.remove('20270102-080000-zzzzzz')).toBe(false);
    expect(box.remove(box.list().find(item => item.image)!.id)).toBe(true);
    expect(readdirSync(folder)).toHaveLength(1);
  });

  it('shows the team the messages without control characters', () => {
    createFeedbackStore(folder).add({ ...message, text: 'Olá\u001b[2J\nlinha dois' });
    const show = (...args: string[]) => execFileSync(process.execPath, ['scripts/show-feedback.ts', ...args], { encoding: 'utf8', env: { ...process.env, LERNPILOT_FEEDBACK_DIR: folder } });
    const text = show();
    expect(text).toContain('Problem auf „notas“');
    expect(text).toContain('Olá [2J linha dois');
    expect(text).not.toContain('\u001b');
    expect(show('delete', createFeedbackStore(folder).list()[0].id)).toBe('Gelöscht.\n');
    expect(show()).toBe('Keine Nachrichten.\n');
  });
});
