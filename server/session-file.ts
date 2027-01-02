import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { z } from 'zod';
import { sessionBrowsers, sessionSystems } from '../src/shared/contracts/sessions.ts';

/** What outlives a restart. The owner is a hash; tokens, address and CSRF code are in `sealed`. */
const savedSession = z.strictObject({
  key: z.string().regex(/^[a-f0-9]{64}$/), id: z.uuid(), owner: z.string().regex(/^[a-f0-9]{64}$/),
  browser: z.enum(sessionBrowsers), system: z.enum(sessionSystems),
  createdAt: z.number().int(), touchedAt: z.number().int(), sealed: z.string().max(20_000),
});
export type SavedSession = z.infer<typeof savedSession>;
const savedFile = z.strictObject({ version: z.literal(1), sessions: z.array(savedSession).max(1000) });

const sealedContent = z.strictObject({
  csrfToken: z.string().min(1),
  provider: z.strictObject({ accessToken: z.string(), refreshToken: z.string(), expiresAt: z.number(),
    user: z.strictObject({ id: z.string(), email: z.string(), mustAccept: z.literal(true).optional(), paused: z.literal(true).optional() }) }),
});
export type SealedContent = z.infer<typeof sealedContent>;

/** The key comes from the cookie, which only the browser keeps: with the file alone nobody can read a token. */
export const sealingKey = (cookieValue: string) => Buffer.from(hkdfSync('sha256', cookieValue, '', 'lernpilot-session-v1', 32));
type Bound = Pick<SavedSession, 'key' | 'id' | 'owner' | 'createdAt'>;
const bound = ({ key, id, owner, createdAt }: Bound) => Buffer.from(JSON.stringify([key, id, owner, createdAt]));

export function seal(secret: Buffer, content: SealedContent, to: Bound): string {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', secret, nonce).setAAD(bound(to));
  const text = Buffer.concat([cipher.update(JSON.stringify(content), 'utf8'), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), text]).toString('base64url');
}

/** Undefined when it was changed, or belongs to another cookie. */
export function unseal(secret: Buffer, sealed: string, to: Bound): SealedContent | undefined {
  try {
    const data = Buffer.from(sealed, 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', secret, data.subarray(0, 12), { authTagLength: 16 }).setAAD(bound(to)).setAuthTag(data.subarray(12, 28));
    return sealedContent.parse(JSON.parse(Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8')));
  } catch { return undefined; }
}

export interface SessionVault {
  load(): SavedSession[];
  save(sessions: SavedSession[]): void;
}

/** One file for one server. `warn` gets a fixed text, never a path or any content. */
export function sessionFile(path: string, warn: (text: string) => void): SessionVault {
  return {
    load() {
      let text: string;
      try { text = readFileSync(path, 'utf8'); } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') warn('Gespeicherte Sitzungen sind nicht lesbar. Alle müssen sich neu anmelden.');
        return [];
      }
      try { return savedFile.parse(JSON.parse(text)).sessions; } catch {
        warn('Gespeicherte Sitzungen sind beschädigt. Alle müssen sich neu anmelden.');
        return [];
      }
    },
    save(sessions) {
      const next = `${path}.next`;
      try {
        mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
        rmSync(next, { force: true });
        writeFileSync(next, JSON.stringify({ version: 1, sessions }), { mode: 0o600, flag: 'wx' });
        renameSync(next, path); // whole or not at all
      } catch {
        warn('Sitzungen konnten nicht gespeichert werden. Ein Neustart meldet alle ab.');
        // An old file would bring back who signed out meanwhile.
        for (const file of [path, next]) try { rmSync(file, { force: true }); } catch { warn('Alte Sitzungsdatei konnte nicht gelöscht werden.'); }
      }
    },
  };
}
