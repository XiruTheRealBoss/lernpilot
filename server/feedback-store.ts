import { randomBytes } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { feedbackInput, type FeedbackInput } from '../src/shared/contracts/feedback.ts';
import { ApiError } from './errors.ts';

const KEPT = 90 * 86_400_000;
const MAX_MESSAGES = 200;
const ID = /^\d{8}-\d{6}-[a-f0-9]{6}$/;
const saved = feedbackInput.omit({ image: true }).extend({ at: z.iso.datetime() });
export interface FeedbackMessage extends z.infer<typeof saved> { id: string; image?: string }

export const feedbackFolder = (port: number, env: NodeJS.ProcessEnv = process.env) => env.LERNPILOT_FEEDBACK_DIR || join(homedir(), '.lernpilot', `feedback-${port}`);

/** Messages to the team as files outside the project. Nothing says whose they are. */
export function createFeedbackStore(folder: string, now: () => Date = () => new Date()) {
  const names = () => { try { return readdirSync(folder); } catch { return []; } };
  const remove = (id: string) => { for (const end of ['json', 'jpg']) rmSync(join(folder, `${id}.${end}`), { force: true }); };
  const list = (): FeedbackMessage[] => {
    const files = new Set(names());
    return [...files].filter(name => name.endsWith('.json') && ID.test(name.slice(0, -5))).sort().reverse().flatMap(name => {
      const id = name.slice(0, -5);
      try {
        return [{ id, ...saved.parse(JSON.parse(readFileSync(join(folder, name), 'utf8'))), ...(files.has(`${id}.jpg`) ? { image: join(folder, `${id}.jpg`) } : {}) }];
      } catch { return []; }
    });
  };
  const prune = () => { for (const message of list()) if (now().getTime() - Date.parse(message.at) >= KEPT) remove(message.id); };
  return {
    list, prune,
    /** False when there is no such message. */
    remove(id: string): boolean { if (!ID.test(id) || !names().includes(`${id}.json`)) return false; remove(id); return true; },
    add({ image, ...message }: FeedbackInput): void {
      prune();
      if (names().filter(name => name.endsWith('.json')).length >= MAX_MESSAGES) throw new ApiError(503, 'FEEDBACK_FULL', 'A caixa de mensagens está cheia. Tente outro dia.');
      const at = now().toISOString();
      const id = `${at.slice(0, 19).replace(/[-:]/g, '').replace('T', '-')}-${randomBytes(3).toString('hex')}`;
      mkdirSync(folder, { recursive: true, mode: 0o700 });
      try {
        if (image) writeFileSync(join(folder, `${id}.jpg`), Buffer.from(image, 'base64'), { mode: 0o600, flag: 'wx' });
        writeFileSync(join(folder, `${id}.json`), JSON.stringify({ at, ...message }), { mode: 0o600, flag: 'wx' });
      } catch (error) { remove(id); throw error; }
    },
  };
}
