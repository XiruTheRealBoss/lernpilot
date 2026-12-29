import type { NormalizedAnnouncement } from '../../types';
import type { NoticeLabel, NoticeReason, NoticeSuggestion } from '../../shared/contracts/alex';
import type { SubjectProgress } from '../analytics/progress';
import { normalize, parseDateFromText } from '../../utils/announcementParser';
import { isPromo, isProtected } from '../school-hub/notices';

/**
 * Alex sorts notices and adapts the order to the student. Pure: no network, no storage, no AI call.
 * The student's data stays here; the server only ever sees the notices. See docs/analytics/ALEX.md.
 */
export interface StudentProfile {
  /** Exams the student entered. */
  exams: readonly { subject: string; date: string }[];
  /** Names of the subjects whose average is below the student's own target. */
  belowTarget: readonly string[];
}

export type ForYou = { kind: 'exam'; days: number } | { kind: 'below_target' };
export interface OrganizedNotice {
  notice: NormalizedAnnouncement;
  label: NoticeLabel;
  reason: NoticeReason;
  dueDate: Date | null;
  forYou: ForYou | null;
  corrected: boolean;
}
export interface OrganizedNotices {
  todo: OrganizedNotice[];
  info: OrganizedNotice[];
  past: OrganizedNotice[];
  promo: OrganizedNotice[];
}

const EXAM_WINDOW_DAYS = 14;
const ACTION = /\bprova|avaliac|\bteste|simulado|\blicao|\blicoes|exercicio|\batividade|trabalho|tarefa|redacao|relatorio|\bpesquisa|\bprojeto|\blista de\b|\bentreg|\bprazo|\bresolv|\brespond|\btraz|\btrag|\bestud(ar|em)\b|\bassin|\bautoriza|\bconfirm|\bpagu|pagamento|\bboleto|\bpreench|\binscrev|matricul/;
/** "A prova foi cancelada" asks for nothing, even though it names a task. */
const CALLED_OFF = /cancelad|suspens|nao havera/;
const REASONS: [NoticeReason, RegExp][] = [
  ['exam', /\bprova|avaliac|\bteste|simulado|recuperac/],
  ['document', /autoriza|\bassin|preench|matricul/],
  ['payment', /boleto|\bpag(u|a|amento)\b|pagamento/],
  ['homework', /\blicao|\blicoes|tarefa|exercicio|trabalho|redacao|relatorio|pesquisa|projeto|entreg/],
  ['meeting', /reuniao/],
  ['schedule', /sem aula|feriado|horario|cancelad|suspens|adiad|remarcad/],
];
const reasonFor = (text: string): NoticeReason => REASONS.find(([, pattern]) => pattern.test(normalize(text)))?.[0] ?? 'other';

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const localDay = (value: string) => { const [y, m, d] = value.split('-').map(Number); return new Date(y, m - 1, d, 23, 59); };

type Decision = Pick<OrganizedNotice, 'label' | 'reason' | 'dueDate'>;

function byRules({ text, creationTime }: NormalizedAnnouncement, today: Date): Decision {
  if (isPromo({ text })) return { label: 'promo', reason: 'promo', dueDate: null };
  const actions = text.split(/(?<=[.!?])\s+|\n+/)
    .filter(sentence => ACTION.test(normalize(sentence)) && !CALLED_OFF.test(normalize(sentence)));
  if (!actions.length) return { label: 'info', reason: reasonFor(text), dueDate: null };
  // Only a date in the same sentence counts: the day of the trip is not the deadline for the signature.
  // A date before the notice itself was misread ("até 10/02" written in December); no deadline beats a wrong one.
  const found = actions.map(sentence => ({ sentence, date: parseDateFromText(sentence, creationTime) }))
    .filter((row): row is { sentence: string; date: Date } => row.date !== null && !(creationTime && row.date < startOfDay(creationTime)))
    .sort((a, b) => a.date.getTime() - b.date.getTime());
  // The next open date decides; a notice has only passed when its last date has.
  const next = found.find(({ date }) => date >= today) ?? found[found.length - 1];
  return { label: 'todo', reason: reasonFor(next?.sentence ?? actions[0]), dueDate: next?.date ?? null };
}

function decide(notice: NormalizedAnnouncement, today: Date, suggestion?: Omit<NoticeSuggestion, 'ref'>): Decision {
  const rules = byRules(notice, today);
  // The model may show more than the rules would, but never hide something that could matter.
  if (!suggestion || (suggestion.label === 'promo' && (rules.label === 'todo' || isProtected(notice)))) return rules;
  const dueDate = suggestion.dueOn ? localDay(suggestion.dueOn) : null;
  if (dueDate && dueDate < today && rules.dueDate && rules.dueDate >= today) return rules;
  return { label: suggestion.label, reason: suggestion.reason, dueDate };
}

function relevance(notice: NormalizedAnnouncement, profile: StudentProfile, now: Date): ForYou | null {
  const subject = normalize(notice.courseName).trim();
  const days = profile.exams.filter(exam => normalize(exam.subject).trim() === subject)
    .map(exam => Math.round((startOfDay(localDay(exam.date)).getTime() - startOfDay(now).getTime()) / 86_400_000))
    .filter(value => value >= 0 && value <= EXAM_WINDOW_DAYS);
  if (days.length) return { kind: 'exam', days: Math.min(...days) };
  return profile.belowTarget.some(name => normalize(name).trim() === subject) ? { kind: 'below_target' } : null;
}

const time = (date: Date | null, missing: number) => date?.getTime() ?? missing;
const order = (a: OrganizedNotice, b: OrganizedNotice) =>
  time(a.dueDate && startOfDay(a.dueDate), Number.MAX_SAFE_INTEGER) - time(b.dueDate && startOfDay(b.dueDate), Number.MAX_SAFE_INTEGER)
  || Number(b.forYou !== null) - Number(a.forYou !== null)
  || time(b.notice.creationTime, 0) - time(a.notice.creationTime, 0);

/** Every notice lands in exactly one group; nothing is ever dropped. */
export function organizeNotices(notices: readonly NormalizedAnnouncement[], { profile, corrections = {}, suggestions = {}, now = new Date() }: {
  profile: StudentProfile;
  corrections?: Readonly<Record<string, NoticeLabel>>;
  /** Validated server answers by notice id; missing ones fall back to the rules. */
  suggestions?: Readonly<Record<string, Omit<NoticeSuggestion, 'ref'>>>;
  now?: Date;
}): OrganizedNotices {
  const groups: OrganizedNotices = { todo: [], info: [], past: [], promo: [] };
  for (const notice of notices) {
    const own = corrections[notice.id] as NoticeLabel | undefined;
    const decision = decide(notice, startOfDay(now), suggestions[notice.id]);
    const item: OrganizedNotice = { notice, ...decision, label: own ?? decision.label, corrected: own !== undefined,
      forYou: relevance(notice, profile, now) };
    const past = item.label === 'todo' && !item.corrected && item.dueDate !== null && item.dueDate < startOfDay(now);
    groups[past ? 'past' : item.label].push(item);
  }
  for (const group of Object.values(groups)) group.sort(order);
  return groups;
}

/** The bridge to "Meu progresso": averages and targets come from there unchanged. */
export const belowTarget = (subjects: readonly SubjectProgress[]) => subjects
  .filter(({ average, target }) => average !== null && target !== null && average < target).map(({ name }) => name);
