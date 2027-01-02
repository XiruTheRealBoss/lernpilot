import { z } from 'zod';
import { accountClient, ApiError, examClient, gradingClient, type AccountExam, type AccountTask } from '../account/client';

/**
 * What a student may read on this device without internet. It exists only after they turned it on for this browser, belongs to
 * one account and never holds grades, the e-mail or a token. Signing out deletes it; an ended session empties it.
 */
const KEY = 'lernpilot:sem-internet';
/** Without an answer of the server for so long, nothing is kept any more. */
export const KEPT_DAYS = 14;

const text = z.string().min(1).max(200);
const instant = z.string().datetime({ offset: true });
const lesson = z.object({ id: z.string().uuid(), title: text, dueAt: instant.nullable(), completedAt: instant.nullable() });
const examDay = z.object({ id: z.string().uuid(), title: text, scheduledOn: z.iso.date(), subject: z.string().max(200).nullable() });
/** `tried`: it was sent once without an answer, so it may have arrived. */
const change = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('done'), id: z.string().uuid(), at: instant, task: z.string().uuid(), title: text, completedAt: instant.nullable() }),
  z.object({ kind: z.literal('lesson'), id: z.string().uuid(), at: instant, title: text, dueAt: instant.nullable(), tried: z.literal(true).optional() }),
  z.object({ kind: z.literal('exam'), id: z.string().uuid(), at: instant, title: text, scheduledOn: z.iso.date(), tried: z.literal(true).optional() }),
]);
/** The server gives no more lessons than this. One just created would be one too many, and the whole copy unreadable. */
const MAX_TASKS = 100;
const copySchema = z.object({
  owner: z.string().uuid(), confirmedAt: instant,
  tasks: z.array(lesson).max(MAX_TASKS).nullable(), exams: z.array(examDay).max(500).nullable(), changes: z.array(change).max(200),
});
export type OfflineCopy = z.infer<typeof copySchema>;
export type OfflineChange = z.infer<typeof change>;
type NewChange = { kind: 'done'; task: string; title: string; completedAt: string | null } | { kind: 'lesson'; title: string; dueAt: string | null } | { kind: 'exam'; title: string; scheduledOn: string };

export function forgetCopy() { try { localStorage.removeItem(KEY); } catch { /* then there is none */ } }

export function readCopy(): OfflineCopy | null {
  try {
    const stored = localStorage.getItem(KEY);
    if (stored === null) return null;
    const copy = copySchema.safeParse(JSON.parse(stored));
    if (copy.success && Date.now() - Date.parse(copy.data.confirmedAt) < KEPT_DAYS * 86_400_000) return copy.data;
  } catch { /* unreadable: gone */ }
  forgetCopy();
  return null;
}

/** False when the browser has no room or keeps nothing. What was there before stays. */
function write(copy: OfflineCopy): boolean {
  try { localStorage.setItem(KEY, JSON.stringify(copy)); return true; } catch { return false; }
}

const ownCopy = (owner: string) => { const copy = readCopy(); return copy?.owner === owner ? copy : null; };
export const keepsCopy = (owner: string) => ownCopy(owner) !== null;
export const startCopy = (owner: string) => write({ owner, confirmedAt: new Date().toISOString(), tasks: null, exams: null, changes: [] });

/** The server ended the session: nothing can be read here any more. Changes not sent yet wait, unseen, for the same account. */
export function closeCopy() {
  const copy = readCopy();
  if (copy) write({ ...copy, tasks: null, exams: null });
}

export function keepTasks(owner: string, tasks: AccountTask[]) {
  const copy = ownCopy(owner);
  if (copy) write({ ...copy, confirmedAt: new Date().toISOString(), tasks: tasks.slice(0, MAX_TASKS).map(({ id, title, dueAt, completedAt }) => ({ id, title, dueAt, completedAt })) });
}

export function keepExams(owner: string, exams: AccountExam[], subjects: { id: string; name: string }[]) {
  const copy = ownCopy(owner);
  if (copy) write({ ...copy, confirmedAt: new Date().toISOString(), exams: exams.slice(0, 500).map(({ id, title, scheduledOn, subjectId }) => (
    { id, title, scheduledOn, subject: subjects.find(subject => subject.id === subjectId)?.name ?? null })) });
}

/** Everything for the next time without internet. Nothing happens for somebody who did not turn it on. */
export async function refreshCopy(owner: string) {
  if (!keepsCopy(owner)) return;
  const [tasks, list, catalog] = await Promise.all([accountClient.tasks(owner), examClient.list(owner), gradingClient.catalog(owner)]);
  keepTasks(owner, tasks); keepExams(owner, list.exams, catalog.subjects);
}

export function addChange(owner: string, added: NewChange): boolean {
  const copy = ownCopy(owner);
  if (!copy || copy.changes.length >= 200) return false;
  // Ticked and unticked again: only the last one counts.
  const changes = added.kind === 'done' ? copy.changes.filter(item => item.kind !== 'done' || item.task !== added.task) : copy.changes;
  return write({ ...copy, changes: [...changes, { ...added, id: crypto.randomUUID(), at: new Date().toISOString() }] });
}

export function dropChange(owner: string, id: string) {
  const copy = ownCopy(owner);
  if (copy) write({ ...copy, changes: copy.changes.filter(item => item.id !== id) });
}

/** No answer, as opposed to a refusal. */
export const unreachable = (failure: unknown) => failure instanceof ApiError && (failure.status === 0 || failure.status >= 500);

async function send(owner: string, item: OfflineChange) {
  if (item.kind === 'done') { await accountClient.complete(item.task, item.completedAt, owner); return; }
  // Sent before, and the answer got lost: look whether it is there instead of creating it twice.
  const since = Date.parse(item.at) - 5 * 60_000; // the clocks may differ a little
  if (item.kind === 'lesson') {
    if (item.tried && (await accountClient.tasks(owner)).some(task => task.title === item.title && Date.parse(task.createdAt) >= since
      && (task.dueAt && Date.parse(task.dueAt)) === (item.dueAt && Date.parse(item.dueAt)))) return;
    await accountClient.create(item.title, item.dueAt, owner);
  } else {
    if (item.tried && (await examClient.list(owner)).exams.some(exam => exam.title === item.title && exam.scheduledOn === item.scheduledOn && Date.parse(exam.createdAt) >= since)) return;
    await examClient.create(owner, { title: item.title, scheduledOn: item.scheduledOn });
  }
}

async function sendAll(owner: string): Promise<{ sent: number; refused: string[] }> {
  const result = { sent: 0, refused: [] as string[] };
  for (let item = ownCopy(owner)?.changes[0]; item; item = ownCopy(owner)?.changes[0]) {
    const { id } = item;
    try {
      const copy = ownCopy(owner);
      if (copy && item.kind !== 'done') write({ ...copy, changes: copy.changes.map(other => other.id === id ? { ...other, tried: true } as OfflineChange : other) });
      await send(owner, item);
      result.sent += 1;
    } catch (failure) {
      // Nobody answered, too many at once, or somebody else is here: the rest waits. Anything else will not get better.
      if (!(failure instanceof ApiError) || failure.status === 0 || failure.status >= 500 || [401, 403, 429].includes(failure.status) || failure.code === 'SESSION_CHANGED') break;
      result.refused.push(item.title);
    }
    dropChange(owner, id);
  }
  return result;
}

/** After the server said who is here. The copy of another account is deleted, never shown or sent. */
export async function sendChanges(owner: string): Promise<{ sent: number; refused: string[] }> {
  const copy = readCopy();
  if (copy && copy.owner !== owner) forgetCopy();
  if (!copy?.changes.length || copy.owner !== owner) return { sent: 0, refused: [] };
  // Two open tabs must not send the same change.
  return navigator.locks ? navigator.locks.request(KEY, () => sendAll(owner)) : sendAll(owner);
}
