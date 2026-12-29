import { z } from 'zod';
import { noticeLabel, noticeReason, type NoticeInput, type NoticeSuggestion } from '../../src/shared/contracts/alex.ts';
import { parseDateFromText } from '../../src/utils/announcementParser.ts';

/** Any provider fits behind this. None is configured yet; tests use a simulated one. */
export interface NoticeModel {
  /** Must really stop its work (and its provider call) on abort; the account may send the next batch right after. */
  classify(notices: readonly NoticeInput[], signal: AbortSignal): Promise<unknown>;
}

/** The browser gives up after 12 seconds, so the model has to be done well before that. */
const MODEL_TIMEOUT_MS = 8_000;

const answerSchema = z.object({
  ref: z.number(),
  label: noticeLabel,
  reason: noticeReason,
  /** The words of the notice that hold the deadline. The date itself is read by our own parser. */
  dueQuote: z.string().trim().min(1).max(200).nullable(),
});

// shortcut: removes contact data with a recognizable form only; names stay, so real notices need a privacy review first.
export function redactContacts(text: string): string {
  return text
    .replace(/[^\s@<>()]+@[^\s@<>()]+/g, '[e-mail]')
    .replace(/\b(?:https?:\/\/|www\.)\S+|\b[a-z][\w-]*(?:\.[\w-]+)+\/\S+/gi, '[link]')
    .replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, '[número]')
    .replace(/(?:\+?\d{2}\s?)?(?:\(\d{2}\)|\b\d{2})[\s-]?(?:9[\s-]?)?\d{4}[\s-]?\d{4}\b|\b9?\d{4}-\d{4}\b/g, '[telefone]');
}

const isoDay = (date: Date) =>
  `${String(date.getFullYear()).padStart(4, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/** Whole words only: "1/12" is not a quote from "21/12", nor "dia 3" from "dia 3 de março". */
function quotes(text: string, quote: string): boolean {
  const literal = quote.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\p{L}\\p{N}/])${literal}(?![\\p{L}\\p{N}/]|\\s+de\\s)`, 'u').test(text);
}

function dueDay(notice: NoticeInput, quote: string | null): string | null {
  if (quote === null || !quotes(notice.text, quote)) return null;
  const [year, month, day] = notice.publishedOn.split('-').map(Number);
  const due = parseDateFromText(quote, new Date(year, month - 1, day, 12));
  if (!due) return null;
  const value = isoDay(due);
  return value >= notice.publishedOn && value <= isoDay(new Date(year + 1, month - 1, day)) ? value : null;
}

/** Optional help: every model failure ends as a missing result, never as an error for the student. */
export async function classifyNotices(model: NoticeModel | undefined, notices: readonly NoticeInput[],
  timeoutMs = MODEL_TIMEOUT_MS): Promise<NoticeSuggestion[]> {
  if (!model) return [];
  const sent = notices.map(notice => ({ ...notice, text: redactContacts(notice.text),
    subject: notice.subject && redactContacts(notice.subject) }));
  const abort = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  let answer: unknown;
  try {
    answer = await Promise.race([
      model.classify(sent, abort.signal),
      // The model may ignore the signal, so the wait ends here either way.
      new Promise<never>((_, reject) => { timer = setTimeout(() => { abort.abort(); reject(new Error('timeout')); }, timeoutMs); }),
    ]);
  } catch { return []; } finally { clearTimeout(timer); }

  const results = new Map<number, NoticeSuggestion>();
  for (const item of Array.isArray(answer) ? answer.slice(0, 50) : []) {
    const parsed = answerSchema.safeParse(item);
    const notice = parsed.success && sent.find(row => row.ref === parsed.data.ref);
    if (!notice || results.has(notice.ref)) continue;
    const { ref, label, reason, dueQuote } = parsed.data;
    results.set(ref, { ref, label, reason, dueOn: label === 'todo' ? dueDay(notice, dueQuote) : null });
  }
  return [...results.values()];
}
