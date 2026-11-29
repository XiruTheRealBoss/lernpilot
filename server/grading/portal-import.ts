import { portalBatchV1, type PortalBatchV1, type SchoolPortalAdapter } from '../../src/shared/contracts/school-portal.ts';
import { gradeOverride, gradingRules, type GradeOverride, type GradingRules } from '../../src/shared/contracts/grading.ts';

type PortalGrade = PortalBatchV1['grades'][number];
type PortalProfile = PortalBatchV1['profiles'][number];
type Original<T> = { revision: number; value: T };
type GradeImport = {
  id: string;
  original: Original<PortalGrade>;
  override?: { change: GradeOverride; basedOn: Original<PortalGrade> };
};
type ProfileImport = {
  original: Original<PortalProfile>;
  history: Original<PortalProfile>[];
  categoryIds: Map<string, string>;
  override?: { rules: GradingRules; basedOn: Original<PortalProfile> };
};
type RecordFor<T> = { id: string; value: T };
export interface PortalState {
  connection: string;
  revision: number;
  lastBatch?: PortalBatchV1;
  subjects: Map<string, RecordFor<PortalBatchV1['subjects'][number]>>;
  periods: Map<string, RecordFor<PortalBatchV1['periods'][number]>>;
  profiles: Map<string, ProfileImport>;
  grades: Map<string, GradeImport>;
}
export function localFixtureAdapter(input: unknown): SchoolPortalAdapter {
  return { read: async () => portalBatchV1.parse(input) };
}
export function emptyPortalState(connection: string): PortalState {
  return { connection, revision: 0, subjects: new Map(), periods: new Map(), profiles: new Map(), grades: new Map() };
}

export const portalScopeKey = (subject: string, period: string) => JSON.stringify([subject, period]);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function unique<T>(rows: readonly T[], key: (row: T) => string) {
  if (new Set(rows.map(key)).size !== rows.length) throw new Error('Duplicate portal identity.');
}

/** Pure reconciliation of normalized fixture data. Throwing never changes the previous state. */
export function reconcilePortal(state: PortalState, input: unknown, createId: () => string): PortalState {
  const batch = portalBatchV1.parse(input);
  if (batch.connection !== state.connection) throw new Error('Connection mismatch.');
  if (batch.revision < state.revision) throw new Error('Stale portal revision.');
  if (batch.revision === state.revision) {
    if (!same(batch, state.lastBatch)) throw new Error('Conflicting data for the same revision.');
    return state;
  }
  unique(batch.subjects, row => row.externalId);
  unique(batch.periods, row => row.externalId);
  unique(batch.profiles, row => portalScopeKey(row.subject, row.period));
  unique(batch.grades, row => row.externalId);

  const prior = structuredClone(state);
  const { subjects, periods, profiles, grades } = prior;
  for (const row of batch.subjects) subjects.set(row.externalId, { id: subjects.get(row.externalId)?.id ?? createId(), value: row });
  for (const row of batch.periods) periods.set(row.externalId, { id: periods.get(row.externalId)?.id ?? createId(), value: row });
  const checkScope = (subject: string, period: string) => {
    if (!subjects.has(subject) || !periods.has(period)) throw new Error('Unknown portal subject or period.');
    return portalScopeKey(subject, period);
  };
  for (const row of batch.profiles) {
    const scope = checkScope(row.subject, row.period);
    unique(row.categories, c => c.externalId);
    const previous = profiles.get(scope);
    const categories = new Map(previous?.original.value.categories.map(c => [c.externalId, c]));
    for (const c of row.categories) categories.set(c.externalId, c);
    const merged = { ...row, categories: [...categories.values()] };
    if (previous && same(previous.original.value, merged)) continue;
    const categoryIds = previous?.categoryIds ?? new Map<string, string>();
    for (const c of merged.categories) if (!categoryIds.has(c.externalId)) categoryIds.set(c.externalId, createId());
    gradingRules.parse(importedRules(merged, categoryIds));
    const original = { revision: batch.revision, value: merged };
    profiles.set(scope, { ...previous, original, categoryIds, history: [...(previous?.history ?? []), original] });
  }
  for (const row of batch.grades) {
    const scope = checkScope(row.subject, row.period);
    if (row.category !== null && !profiles.get(scope)?.categoryIds.has(row.category)) throw new Error('Unknown portal category.');
    const previous = grades.get(row.externalId);
    if (previous) {
      const old = previous.original.value;
      if (old.subject !== row.subject || old.period !== row.period || old.kind !== row.kind) throw new Error('Conflicting grade identity.');
      if (same(old, row)) continue;
    }
    grades.set(row.externalId, { ...previous, id: previous?.id ?? createId(), original: { revision: batch.revision, value: row } });
  }
  return { ...prior, revision: batch.revision, lastBatch: batch };
}

function importedRules(row: PortalProfile, categoryIds: Map<string, string>): GradingRules {
  return { mode: row.mode, scale: row.scale, rounding: row.rounding, allowProvisional: row.allowProvisional,
    missingWeight: row.missingWeight,
    categories: row.categories.map(c => ({ id: categoryIds.get(c.externalId)!, name: c.name, percent: c.percent })) };
}

export function setFixtureGradeOverride(state: PortalState, key: string, change: GradeOverride | null): PortalState {
  const previous = state.grades.get(key);
  if (!previous) throw new Error('Unknown grade.');
  const parsed = change && gradeOverride.parse(change);
  if (parsed?.value != null) {
    const scale = previous.original.value.scale;
    if (!scale || parsed.value < scale.min || parsed.value > scale.max) throw new Error('Personal grade requires a matching scale.');
  }
  const grades = new Map(state.grades);
  grades.set(key, { ...previous, override: parsed ? { change: parsed, basedOn: previous.original } : undefined });
  return { ...state, grades };
}

export function setFixtureProfileOverride(state: PortalState, scope: string, rules: GradingRules | null): PortalState {
  const previous = state.profiles.get(scope);
  if (!previous) throw new Error('Unknown profile.');
  const profiles = new Map(state.profiles);
  profiles.set(scope, { ...previous, override: rules ? { rules: gradingRules.parse(rules), basedOn: previous.original } : undefined });
  return { ...state, profiles };
}

export function fixtureGrade(entry: GradeImport) {
  const { value: original } = entry.original;
  const change = entry.override?.change;
  const basis = entry.override?.basedOn.value;
  const scaleChanged = basis !== undefined && !same(basis.scale, original.scale);
  const conflict = Boolean(change && basis && ((change.value !== null && (scaleChanged || original.value !== basis.value)) ||
    (change.weight !== null && original.weight !== basis.weight)));
  return { original, value: scaleChanged ? original.value : change?.value ?? original.value,
    weight: change?.weight ?? original.weight, conflict, origin: change ? 'personal' : 'portal_fixture' };
}

export function fixtureProfile(entry: ProfileImport) {
  const original = importedRules(entry.original.value, entry.categoryIds);
  if (!entry.override) return { original, effective: original, conflict: false };
  const previous = importedRules(entry.override.basedOn.value, entry.categoryIds);
  const rules = entry.override.rules;
  const ids = new Set([...previous.categories, ...rules.categories].map(c => c.id));
  const effective = rules.mode === 'categories'
    ? { ...rules, categories: [...rules.categories, ...original.categories.filter(c => !ids.has(c.id))] }
    : rules;
  return { original, effective, conflict: !same(entry.override.basedOn.value, entry.original.value) };
}
