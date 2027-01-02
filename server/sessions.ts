import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import type { AccountSession, SessionDevice } from '../src/shared/contracts/sessions.ts';
import type { ProviderSession } from './types.ts';
import { ApiError, unauthenticated } from './errors.ts';
import { seal, sealingKey, unseal, type SavedSession, type SessionVault } from './session-file.ts';

export const SESSION_COOKIE = 'lp_local_session';
/** One account cannot take the places of everybody else. */
const MAX_PER_ACCOUNT = 5;
/** How old the saved time of the last use may be. After a restart a session ends up to this much earlier, never later. */
const TOUCH_SAVED_EVERY = 60_000;
const token = () => randomBytes(32).toString('base64url');
const digest = (value: string) => createHash('sha256').update(value).digest('hex');

export interface LocalSession {
  key: string;
  /** Names the session in the list of devices. Unlike the key, it may leave the server. */
  id: string;
  device: SessionDevice;
  csrfToken: string;
  createdAt: number;
  touchedAt: number;
  provider?: ProviderSession;
  /** Opens what was saved. Made from the cookie value, which is not kept. */
  secret?: Buffer;
  /** As read from the file, until its browser comes back with the cookie. */
  saved?: SavedSession;
  touchSavedAt?: number;
  pending: Promise<void>;
  /** Requests being answered with it: a sign-in under way must not lose its session. */
  busy: number;
}

export class SessionStore {
  private readonly entries = new Map<string, LocalSession>();
  private readonly now: () => number;
  private readonly maxSessions: number;

  private readonly vault?: SessionVault;

  constructor(now: () => number = Date.now, maxSessions = 100, vault?: SessionVault) {
    this.now = now;
    this.maxSessions = maxSessions;
    this.vault = vault;
    for (const saved of vault?.load() ?? []) {
      const entry: LocalSession = { key: saved.key, id: saved.id, device: { browser: saved.browser, system: saved.system }, csrfToken: '',
        createdAt: saved.createdAt, touchedAt: saved.touchedAt, saved, pending: Promise.resolve(), busy: 0 };
      // A time to come would outlive the limits: the clock was wrong, then or now.
      if (saved.createdAt <= saved.touchedAt && saved.touchedAt <= now() && !this.expired(entry)) this.entries.set(entry.key, entry);
    }
  }

  /** Visitors who never signed in are not saved. */
  save(): void {
    this.vault?.save([...this.entries.values()].flatMap((entry): SavedSession[] => {
      if (this.expired(entry)) return [];
      if (entry.saved) return [entry.saved];
      if (!entry.provider || !entry.secret) return [];
      const { key, id, device, createdAt, touchedAt, csrfToken, provider } = entry;
      entry.touchSavedAt = touchedAt;
      const open = { key, id, owner: digest(provider.user.id), createdAt };
      return [{ ...open, ...device, touchedAt, sealed: seal(entry.secret, { csrfToken, provider }, open) }];
    }));
  }

  /** Forgets what is over, also in the file. */
  prune(): void {
    const before = this.entries.size;
    for (const [key, entry] of this.entries) if (this.expired(entry)) this.entries.delete(key);
    if (this.entries.size !== before) this.save();
  }

  private signedIn(entry: LocalSession): boolean { return !!(entry.provider || entry.saved); }
  private ownedBy(entry: LocalSession, id: string): boolean {
    return entry.provider ? entry.provider.user.id === id : entry.saved?.owner === digest(id);
  }

  private expired(session: LocalSession): boolean {
    const age = this.now() - session.createdAt;
    const idle = this.now() - session.touchedAt;
    return age >= (this.signedIn(session) ? 8 * 60 * 60_000 : 10 * 60_000)
      || idle >= (this.signedIn(session) ? 30 * 60_000 : 10 * 60_000);
  }

  create(device: SessionDevice = { browser: 'other', system: 'other' }): { cookieValue: string; session: LocalSession } {
    for (const [key, entry] of this.entries) if (this.expired(entry)) this.entries.delete(key);
    // Visitors who never signed in make room, oldest first; an account never does.
    if (this.entries.size >= this.maxSessions) {
      const idle = [...this.entries.values()].find(entry => !this.signedIn(entry) && !entry.busy);
      if (idle) this.entries.delete(idle.key);
    }
    if (this.entries.size >= this.maxSessions) throw new ApiError(429, 'SESSION_LIMIT', 'Há sessões de teste demais. Tente de novo mais tarde.');
    const cookieValue = token();
    const session: LocalSession = { key: digest(cookieValue), secret: sealingKey(cookieValue), id: randomUUID(), device, csrfToken: token(), createdAt: this.now(), touchedAt: this.now(), pending: Promise.resolve(), busy: 0 };
    this.entries.set(session.key, session);
    return { cookieValue, session };
  }

  read(cookieHeader: string | undefined): LocalSession | undefined {
    const values = (cookieHeader ?? '').split(';').map(part => part.trim())
      .filter(part => part.startsWith(`${SESSION_COOKIE}=`));
    if (values.length !== 1) return undefined;
    const value = values[0].slice(SESSION_COOKIE.length + 1);
    if (!/^[A-Za-z0-9_-]{43}$/.test(value)) return undefined;
    const entry = this.entries.get(digest(value));
    if (!entry || this.expired(entry)) {
      if (entry) this.remove(entry);
      return undefined;
    }
    if (entry.saved) {
      const secret = sealingKey(value);
      const content = unseal(secret, entry.saved.sealed, entry.saved);
      if (!content || digest(content.provider.user.id) !== entry.saved.owner) { this.remove(entry); return undefined; }
      Object.assign(entry, { ...content, secret, touchSavedAt: entry.touchedAt, saved: undefined });
    }
    return entry;
  }

  /** Signed-in sessions of an account beyond the newest five. They end here; the caller ends them at the provider. */
  dropOldest(id: string): LocalSession[] {
    const own = [...this.entries.values()].filter(entry => this.ownedBy(entry, id) && !this.expired(entry));
    const old = own.slice(0, Math.max(0, own.length - MAX_PER_ACCOUNT));
    for (const entry of old) this.entries.delete(entry.key);
    if (old.length) this.save();
    return old;
  }

  /** Where an account is signed in, the last used first. */
  listAccount(owner: string, current: LocalSession): AccountSession[] {
    return [...this.entries.values()].filter(entry => this.ownedBy(entry, owner) && !this.expired(entry))
      .sort((a, b) => b.touchedAt - a.touchedAt)
      .map(entry => ({ id: entry.id, ...entry.device, signedInAt: new Date(entry.createdAt).toISOString(),
        lastActiveAt: new Date(entry.touchedAt).toISOString(), current: entry === current }));
  }

  /** Ends the other sign-ins of an account, or only the one named. They end here; the caller ends them at the provider. */
  endOthers(owner: string, current: LocalSession, id?: string): LocalSession[] {
    const others = [...this.entries.values()].filter(entry => entry !== current && this.ownedBy(entry, owner) && (id === undefined || entry.id === id));
    for (const entry of others) this.entries.delete(entry.key);
    if (others.length) this.save();
    return others;
  }

  isActive(session: LocalSession): boolean {
    return this.entries.get(session.key) === session && !this.expired(session);
  }

  touch(session: LocalSession): void {
    session.touchedAt = this.now();
    if (session.touchedAt - (session.touchSavedAt ?? -Infinity) >= TOUCH_SAVED_EVERY) this.save();
  }
  /** A sign-in or renewed tokens. Saved at once: the old renewal token is spent. */
  keep(session: LocalSession, provider: ProviderSession): void {
    session.provider = provider;
    this.save();
  }
  /** Ends every session of an account, on all devices. */
  removeAccount(id: string): void {
    for (const [key, entry] of this.entries) if (this.ownedBy(entry, id)) this.entries.delete(key);
    this.save();
  }
  remove(session: LocalSession): void {
    if (this.entries.get(session.key) !== session) return;
    this.entries.delete(session.key);
    if (this.signedIn(session)) this.save();
  }

  private readonly lines = new Map<string, Promise<unknown>>();
  /** One after the other for the whole account, also from different devices. */
  async inOrder<T>(owner: string, action: () => Promise<T>): Promise<T> {
    const turn = (this.lines.get(owner) ?? Promise.resolve()).then(action);
    const line = turn.catch(() => undefined);
    this.lines.set(owner, line);
    try { return await turn; } finally { if (this.lines.get(owner) === line) this.lines.delete(owner); }
  }

  /** Serializes refresh/login/logout so simultaneous requests cannot reuse rotating refresh tokens. */
  async exclusive<T>(session: LocalSession, action: () => Promise<T>): Promise<T> {
    session.busy++;
    const previous = session.pending;
    let release!: () => void;
    session.pending = new Promise<void>(resolve => { release = resolve; });
    await previous;
    try {
      if (!this.isActive(session)) throw unauthenticated();
      return await action();
    } finally { session.busy--; release(); }
  }
}

export function csrfMatches(expected: string, supplied: string | string[] | undefined): boolean {
  if (typeof supplied !== 'string' || supplied.length !== expected.length) return false;
  const candidate = Buffer.from(supplied);
  const known = Buffer.from(expected);
  return candidate.length === known.length && timingSafeEqual(known, candidate);
}

export function sessionCookie(value: string): string {
  // Secure is intentionally unavailable on this loopback-only HTTP test server.
  // A production deployment must use HTTPS and a separately reviewed cookie/session configuration.
  // Without an age it ends with the browser: school computers are shared.
  // Never cleared: a late answer to a sign-out would take the cookie of who signed in meanwhile. Its session is gone anyway.
  return `${SESSION_COOKIE}=${value}; Path=/api/v1; HttpOnly; SameSite=Strict`;
}
