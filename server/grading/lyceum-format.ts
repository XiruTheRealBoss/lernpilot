import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { portalBatchV1, type PortalBatchV1 } from '../../src/shared/contracts/school-portal.ts';
import type { PortalNotice } from '../../src/shared/contracts/portal-import.ts';
import { emptyPortalState, reconcilePortal } from './portal-import.ts';

type Raw = Record<string, unknown>;
type Scale = { min: number; max: number };
export interface LyceumOptions {
  /** Stable name of this connection. Only `fixture-…` can be delivered today. */
  connection: string;
  revision: number;
  /** The report card names a semester only by its code. Name and dates come from the school year, never from a guess. */
  periods: readonly { code: string; /** The portal's codes start again every year. With an id, last year's grades stay apart. */ id?: string; name: string; startsOn: string; endsOn: string }[];
  /** Scale of the report card, or null when it is not confirmed. An evaluation's own maximum wins. */
  scale: Scale | null;
}
export interface LyceumReport {
  /** Report card: a list of subjects or a page `{ content: [...] }`. */
  boletim: unknown;
  /** Optional evaluations per subject; they carry the date and the maximum. */
  provas?: readonly { subject: string; items: readonly unknown[] }[];
}

const KEY_LIMIT = 120;
const isoDate = z.iso.date();
const isObject = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value);
const objects = (value: unknown): Raw[] =>
  (Array.isArray(value) ? value : isObject(value) && Array.isArray(value.content) ? value.content : []).filter(isObject);
/** Invisible characters that turn the reading direction would show "8,5" as "5,8". */
const INVISIBLE = /[\p{Cc}\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/gu;
const text = (value: unknown): string =>
  typeof value === 'string' ? value.replace(INVISIBLE, ' ').replace(/(\p{M}{4})\p{M}+/gu, '$1').trim() : typeof value === 'number' && Number.isFinite(value) ? String(value) : '';
const at = (value: unknown, ...path: string[]): unknown =>
  path.reduce<unknown>((current, key) => isObject(current) ? current[key] : undefined, value);
export const comparable = (value: string) =>
  value.normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ').trim().toLowerCase();

/** null = no grade yet, undefined = not a plain number. "10/20" or "AB" is never turned into a grade. */
function grade(value: unknown): number | null | undefined {
  const raw = text(value).replace(',', '.');
  if (!raw) return value == null || typeof value === 'string' ? null : undefined;
  return /^-?\d{1,7}(\.\d+)?$/.test(raw) ? Number(Number(raw).toFixed(4)) : undefined;
}

function day(value: unknown): string | null {
  const raw = text(value);
  const br = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s|$)/.exec(raw);
  let result = br ? `${br[3]}-${br[2].padStart(2, '0')}-${br[1].padStart(2, '0')}` : raw.slice(0, 10);
  if (/^\d{12,13}$/.test(raw)) {
    result = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date(Number(raw)));
  }
  return isoDate.safeParse(result).success ? result : null;
}

const smallWords = new Set(['a', 'as', 'à', 'da', 'das', 'de', 'do', 'dos', 'e', 'em', 'o', 'os']);
function displayName(raw: string): string {
  if (raw.length <= 3 || raw !== raw.toUpperCase()) return raw.slice(0, 120).trim();
  return raw.toLowerCase().split(/\s+/).map((word, index) =>
    index && smallWords.has(word) ? word : word.charAt(0).toUpperCase() + word.slice(1)).join(' ').slice(0, 120).trim();
}

/** Characters outside the contract's key alphabet are escaped, so different codes stay different. */
const key = (value: string) => value.replace(/[^A-Za-z0-9._:-]/gu, char => `.${char.codePointAt(0)!.toString(16)}.`);

/**
 * Pure translation of a Lyceum report card into our import contract. The field names follow the
 * team's reading of the portal and are not confirmed by the school. No network, no credentials.
 * Teachers, attendance and formulas are deliberately not taken over.
 */
export function translateLyceumReport(report: LyceumReport, options: LyceumOptions): { batch: PortalBatchV1; notices: PortalNotice[] } {
  const notices = new Map<PortalNotice['code'], PortalNotice>();
  const notice = (code: PortalNotice['code'], example: string) => {
    const entry = notices.get(code) ?? { code, count: 0, examples: [] };
    entry.count += 1;
    if (entry.examples.length < 3) entry.examples.push(example.slice(0, 200));
    notices.set(code, entry);
  };
  const periods = new Map(options.periods.map(period => [period.code, period]));
  const details = new Map<string, Raw>();
  for (const block of report.provas ?? []) {
    for (const item of objects(block.items)) {
      const code = text(item.codProva);
      if (code) details.set(JSON.stringify([comparable(block.subject), code]), item);
    }
  }

  const subjects = new Map<string, PortalBatchV1['subjects'][number]>();
  const usedPeriods = new Set<string>();
  const grades = new Map<string, PortalBatchV1['grades'][number]>();
  for (const row of objects(report.boletim)) {
    const rawName = text(row.nomeDisciplina);
    if (!rawName) continue;
    const name = displayName(rawName);
    const tests = objects(row.provas);
    const code = text(row.codDisciplina) || text(row.disciplina) || text(tests[0]?.codDisciplina);
    const subject = key(code || `nome:${comparable(rawName)}`);

    const add = (input: { id: string; label: string; period: string; kind: 'assessment' | 'official_total'; raw: unknown; detail?: Raw }) => {
      const where = `${name}: ${input.label}`;
      const value = grade(input.raw);
      // The report card also lists slots that are never used. An empty slot is not a pending grade.
      if (value === null) return;
      if (value === undefined) return notice('invalid_grade', where);
      const period = periods.get(input.period);
      if (!period) return notice('unknown_period', where);
      const externalId = `${subject}:${period.id ? `${key(period.id)}:` : ''}${key(input.id)}`;
      if (options.connection.length + 1 + externalId.length > KEY_LIMIT) return notice('invalid_code', where);
      if (grades.has(externalId)) return notice('duplicate', where);
      const max = grade(input.detail?.notaMaxima);
      const scale = max ? { min: 0, max } : options.scale;
      if (scale && (scale.max <= scale.min || value < scale.min || value > scale.max)) return notice('out_of_scale', where);
      const date = day(input.detail?.dataProva);
      if (!date && input.kind === 'assessment') notice('no_date', where);
      subjects.set(subject, { externalId: subject, name });
      usedPeriods.add(period.code);
      grades.set(externalId, { externalId, subject, period: key(period.id ?? period.code), category: null, label: input.label,
        kind: input.kind, value, scale, weight: null, recordedOn: date ?? period.endsOn });
    };

    const averages = objects(row.mediaSubperiodos).map(average =>
      ({ period: text(at(average, 'periodo', 'subPeriodo', 'codSubPeriodo')), raw: average.nota }));
    for (const test of tests) {
      const testCode = text(test.codigoProva);
      if (!testCode) continue;
      const label = text(test.nomeProva).replace(/^\d+º\s*Semestre\s*-\s*/i, '').slice(0, 200).trim() || testCode.slice(0, 200);
      const period = text(at(test, 'periodo', 'subPeriodo', 'codSubPeriodo')) || (/_(\d+)$/.exec(testCode)?.[1] ?? '');
      // The portal lists its own averages among the tests. They are never single grades, and a copy is left out.
      const computed = /^média(?!\p{L})/iu.test(label);
      if (computed && grade(test.nota) != null
        && averages.some(average => average.period === period && grade(average.raw) === grade(test.nota))) continue;
      add({ id: testCode, kind: computed ? 'official_total' : 'assessment', raw: test.nota, label, period,
        detail: details.get(JSON.stringify([comparable(rawName), testCode])) });
    }
    for (const { period, raw } of averages) add({ id: `media:${period}`, kind: 'official_total', raw, label: 'Média oficial', period });
  }

  const batch = portalBatchV1.parse({
    schemaVersion: 1, connection: options.connection, revision: options.revision,
    subjects: [...subjects.values()],
    periods: options.periods.filter(period => usedPeriods.has(period.code))
      .map(({ code, id, ...period }) => ({ externalId: key(id ?? code), ...period })),
    // The portal's formula is not translated: a wrong rule would be worse than none.
    profiles: [], grades: [...grades.values()],
  });
  // Same rules as every other import: unique identities and only known references.
  reconcilePortal(emptyPortalState(batch.connection), batch, randomUUID);
  return { batch, notices: [...notices.values()] };
}
