import { afterEach, describe, expect, it, vi } from 'vitest';
import { calculateGrading, type GradingInput } from './engine';
import { emptyScenario, requiredGrade, simulateGrading, simulationBase, type HypotheticalGrade, type Requirement,
  type Scenario, type SimulationBase, type Slot } from './simulation';
import source from './simulation.ts?raw';
import type { GradeRecord, GradingResult, GradingRules } from '../../shared/contracts/grading';

const cat = (n: number) => `a0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const SCALE = { min: 0, max: 10 };
const rules = (percents: number[] | null, places = 2, extra: Partial<GradingRules> = {}): GradingRules => ({
  mode: percents ? 'categories' : 'direct',
  categories: (percents ?? []).map((percent, n) => ({ id: cat(n), name: `Fiktiv ${n}`, percent })),
  scale: SCALE, rounding: { places, method: 'half-away-from-zero' }, allowProvisional: false, missingWeight: 'equal', ...extra,
});
const grade = (id: string, category: number | null, value: number | null, weight: number | null = null): GradingInput =>
  ({ id, categoryId: category === null ? null : cat(category), value, weight, scale: { ...SCALE } });
const base = (r: GradingRules, entries: GradingInput[]): SimulationBase => ({ profileId: 'p', rules: r, entries });
const extra = (id: string, category: number | null, value: number | null, weight: number | null = null): HypotheticalGrade =>
  ({ id, categoryId: category === null ? null : cat(category), value, weight });
const scenario = (pending: Record<string, number | null> = {}, extras: HypotheticalGrade[] = []): Scenario => ({ pending, extra: extras });

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') { Object.values(value).forEach(deepFreeze); Object.freeze(value); }
  return value;
}

/** Engine average with the slot set to a value, independently of requiredGrade. */
function averageWith(b: SimulationBase, s: Scenario, slot: Slot, value: number) {
  const pending = slot.kind === 'pending' ? { ...s.pending, [slot.id]: value } : s.pending;
  const extras = s.extra.map(g => slot.kind === 'extra' && g.id === slot.id ? { ...g, value } : g);
  const inputs = [...b.entries.map(e => e.id in pending ? { ...e, value: pending[e.id] } : e),
    ...extras.map(g => ({ ...g, scale: b.rules.scale ?? SCALE }))];
  return calculateGrading(b.rules, inputs).average;
}

describe('simulationBase: same engine input as the server', () => {
  const profile = (id: string, origin: 'manual' | 'portal_fixture', r: GradingRules | null) =>
    ({ id, subject_id: 's', period_id: 't', based_on: null, origin, external_version: null, rules: r, created_at: '2026-12-01T00:00:00Z' });
  const record = (id: string, patch: Partial<GradeRecord>): GradeRecord => ({
    id, subject_id: 's', period_id: 't', label: id, value: 5, scale_min: 0, scale_max: 10, weight: 1, recorded_on: '2026-12-01',
    source: 'manual', grading_profile_id: null, category_id: null, grade_kind: 'assessment', fixture_external_id: null,
    fixture_version: null, personal_value: null, personal_weight: null, personal_category_id: null, personal_basis_version: null, ...patch,
  });
  const result = (profiles: ReturnType<typeof profile>[], entries: GradeRecord[], profileId: string) =>
    ({ profiles, entries, calculation: { profileId }, portalOriginalCalculation: null, conflictedGradeIds: [], profileConflict: false }) as unknown as GradingResult;

  it('prefers the manual profile, applies personal corrections and skips non-assessments', () => {
    const data = result([profile('portal', 'portal_fixture', rules([100])), profile('manual', 'manual', rules(null))], [
      record('a', { value: 4, personal_value: 9, weight: 1, personal_weight: 3 }),
      record('b', { value: null }),
      record('total', { grade_kind: 'official_total', value: 8 }),
      record('calc', { source: 'calculated' }),
      record('sim', { source: 'simulated' }),
      record('imp', { source: 'imported', value: 7 }),
    ], 'manual');
    const b = simulationBase(data)!;
    expect(b.profileId).toBe('manual');
    expect(b.rules.mode).toBe('direct');
    expect(b.entries.map(e => [e.id, e.value, e.weight])).toEqual([['a', 9, 3], ['b', null, 1], ['imp', 7, 1]]);
  });
  it('falls back to the portal profile and refuses when the calculation used another profile', () => {
    const portal = result([profile('portal', 'portal_fixture', rules([100])), profile('manual', 'manual', null)], [], 'portal');
    expect(simulationBase(portal)?.profileId).toBe('portal');
    expect(simulationBase({ ...portal, calculation: null })).toBeNull();
    expect(simulationBase(result([profile('portal', 'portal_fixture', rules([100]))], [], 'other'))).toBeNull();
  });
});

describe('simulateGrading', () => {
  const r = rules([50, 20, 30]);
  const b = base(r, [grade('a', 0, 6), grade('b', 0, 8), grade('c', 1, 9), grade('d', 2, 7), grade('open', 2, null)]);

  it('keeps the current average apart from the simulated one and reports the difference', () => {
    const result = simulateGrading(b, scenario({ open: 10 }));
    expect(result.origin).toBe('simulated');
    expect(result.current).toEqual(calculateGrading(r, b.entries));
    expect(result.current.state).toBe('unavailable');
    expect(result.simulated).toEqual(calculateGrading(r, [...b.entries.slice(0, 4), grade('open', 2, 10)]));
    expect(result.simulated?.average).toBe(7.85); // 7*50 % + 9*20 % + 8.5*30 %
    expect(result.delta).toBeNull(); // no current average without allowProvisional
    const provisional = base({ ...r, allowProvisional: true }, [...b.entries]);
    const withDelta = simulateGrading(provisional, scenario({ open: 10 }));
    expect(withDelta.current.average).toBe(7.4);
    expect(withDelta.delta).toBe(0.45);
  });
  it('adds hypothetical assessments, also to an empty category', () => {
    const empty = base(r, [grade('a', 0, 6), grade('c', 1, 9)]);
    const result = simulateGrading(empty, scenario({}, [extra('x', 2, 8), extra('y', 2, 6, 3)]));
    expect(result.simulated?.average).toBe(calculateGrading(r, [...empty.entries, grade('x', 2, 8), grade('y', 2, 6, 3)]).average);
    expect(result.simulated?.state).toBe('complete');
  });
  it('rejects invalid scenarios instead of calculating them', () => {
    const cases: [Scenario, string][] = [
      [scenario({ a: 5 }), 'unknown_pending'], [scenario({ nope: 5 }), 'unknown_pending'],
      [scenario({ open: 10.5 }), 'invalid_value'], [scenario({ open: 7.12345 }), 'invalid_value'], [scenario({ open: -1 }), 'invalid_value'],
      [scenario({}, [extra('x', 2, 11)]), 'invalid_value'], [scenario({}, [extra('x', 2, 5, 0)]), 'invalid_weight'],
      [scenario({}, [extra('x', 2, 5, -1)]), 'invalid_weight'], [scenario({}, [extra('x', 9, 5)]), 'unknown_category'],
      [scenario({}, [extra('x', null, 5)]), 'unknown_category'], [scenario({}, [extra('a', 2, 5)]), 'duplicate_id'],
      [scenario({}, [extra('x', 2, 5), extra('x', 2, 6)]), 'duplicate_id'],
    ];
    for (const [s, problem] of cases) {
      const result = simulateGrading(b, s);
      expect(result.problems).toContain(problem);
      expect(result.simulated).toBeNull();
    }
    expect(simulateGrading(base({ ...rules(null), scale: null }, []), scenario({}, [extra('x', null, 5)])).problems).toContain('no_scale');
    expect(simulateGrading(base(rules(null), []), scenario({}, [extra('x', 0, 5)])).problems).toContain('unknown_category');
  });
  it('never changes the real data or the scenario', () => {
    const frozen = deepFreeze(structuredClone(b));
    const s = deepFreeze(scenario({ open: 9 }, [extra('x', 1, 4, 2)]));
    const before = JSON.stringify([frozen, s]);
    simulateGrading(frozen, s);
    requiredGrade(frozen, s, { kind: 'extra', id: 'x' }, 8);
    expect(JSON.stringify([frozen, s])).toBe(before);
    expect(simulateGrading(frozen, emptyScenario).simulated).toEqual(simulateGrading(frozen, emptyScenario).current);
  });
});

describe('requiredGrade', () => {
  const direct = (places: number) => base(rules(null, places), [grade('a', null, 6, 1), grade('slot', null, null, 1)]);
  const slot: Slot = { kind: 'pending', id: 'slot' };

  it('uses the rounded average the app shows: minimum grade reaches, the next smaller one does not', () => {
    // (6 + x) / 2 rounded half away from zero must reach 7; e.g. 6.995 already rounds to 7.00.
    expect(requiredGrade(direct(0), emptyScenario, slot, 7)).toMatchObject({ status: 'required', grade: 7, average: 7, belowGrade: 6.9999, belowAverage: 6 });
    expect(requiredGrade(direct(2), emptyScenario, slot, 7)).toMatchObject({ status: 'required', grade: 7.99, average: 7, belowGrade: 7.9899, belowAverage: 6.99 });
    expect(requiredGrade(direct(4), emptyScenario, slot, 7)).toMatchObject({ status: 'required', grade: 7.9999, average: 7, belowGrade: 7.9998, belowAverage: 6.9999 });
    expect(requiredGrade(direct(2), emptyScenario, slot, 7, 0.5)).toMatchObject({ status: 'required', grade: 8, belowGrade: 7.5, belowAverage: 6.75 });
  });
  it('reports an already reached target and an impossible one', () => {
    expect(requiredGrade(direct(2), emptyScenario, slot, 3)).toMatchObject({ status: 'reached', grade: 0, average: 3 });
    expect(requiredGrade(direct(2), emptyScenario, slot, 9)).toMatchObject({ status: 'impossible', bestGrade: 10, bestAverage: 8 });
  });
  it('keeps the current average, the scenario average and the slot apart', () => {
    const b = base(rules(null, 2, { allowProvisional: true }), [grade('a', null, 6), grade('slot', null, null), grade('other', null, null)]);
    const alone = requiredGrade(b, emptyScenario, slot, 7);
    const helped = requiredGrade(b, scenario({ other: 10 }), slot, 7);
    expect(alone).toMatchObject({ status: 'required', grade: 7.99, currentAverage: 6, scenarioAverage: 6, provisional: true });
    expect(helped).toMatchObject({ status: 'required', grade: 4.985, belowGrade: 4.9849, belowAverage: 6.99, currentAverage: 6, scenarioAverage: 8, provisional: false });
  });
  it('covers zero-percent categories, empty categories and coarse grids', () => {
    const zero = base(rules([100, 0]), [grade('a', 0, 6), grade('slot', 1, null)]);
    expect(requiredGrade(zero, emptyScenario, slot, 6)).toMatchObject({ status: 'reached', average: 6 });
    expect(requiredGrade(zero, emptyScenario, slot, 7)).toMatchObject({ status: 'impossible', bestAverage: 6 });
    const empty = base(rules([50, 50]), [grade('a', 0, 6)]);
    const hypothetical = scenario({}, [extra('slot', 1, null)]);
    expect(requiredGrade(empty, hypothetical, { kind: 'extra', id: 'slot' }, 8)).toMatchObject({ status: 'required', grade: 9.99, average: 8, belowAverage: 7.99, scenarioAverage: null });
    const uneven = base({ ...rules(null), scale: { min: 0, max: 10 } }, [grade('a', null, 10), grade('slot', null, null)]);
    expect(requiredGrade(uneven, emptyScenario, slot, 9.96, 0.3)).toMatchObject({ status: 'impossible', bestGrade: 9.9, bestAverage: 9.95 });
    expect(requiredGrade(uneven, emptyScenario, slot, 9.9, 0.3)).toMatchObject({ status: 'required', grade: 9.9, belowGrade: 9.6, belowAverage: 9.8 });
  });
  it('needs the other open assessments filled when the profile is not provisional', () => {
    const b = base(rules(null), [grade('a', null, 6), grade('slot', null, null), grade('other', null, null)]);
    expect(requiredGrade(b, emptyScenario, slot, 7)).toMatchObject({ status: 'unavailable', problems: ['other_pending'], currentAverage: null });
    expect(requiredGrade(b, scenario({ other: 7 }), slot, 7)).toMatchObject({ status: 'required', grade: 7.985, belowAverage: 6.99, provisional: false });
    const unknownWeight = base(rules(null, 2, { missingWeight: 'unknown' }), [grade('a', null, 6, 1)]);
    expect(requiredGrade(unknownWeight, scenario({}, [extra('slot', null, null)]), { kind: 'extra', id: 'slot' }, 7))
      .toMatchObject({ status: 'unavailable', problems: ['unknown_item_weight'] });
  });
  it('rejects invalid targets, steps and slots', () => {
    const b = direct(2);
    const wide = base(rules(null), [grade('a', null, 6), { ...grade('slot', null, null), scale: { min: 0, max: 100 } }]);
    expect(requiredGrade(wide, emptyScenario, slot, 50)).toMatchObject({ status: 'invalid', problems: ['invalid_target'] });
    expect(requiredGrade(wide, emptyScenario, slot, 5)).toMatchObject({ status: 'unavailable', problems: ['incompatible_scale'] });
    expect(requiredGrade(b, emptyScenario, slot, 11)).toMatchObject({ status: 'invalid', problems: ['invalid_target'] });
    expect(requiredGrade(b, emptyScenario, slot, 7.12345)).toMatchObject({ status: 'invalid', problems: ['invalid_target'] });
    for (const step of [0, -1, 0.00005, Number.NaN]) {
      expect(requiredGrade(b, emptyScenario, slot, 7, step)).toMatchObject({ status: 'invalid', problems: ['invalid_step'] });
    }
    expect(requiredGrade(b, emptyScenario, { kind: 'pending', id: 'a' }, 7)).toMatchObject({ status: 'invalid', problems: ['unknown_slot'] });
    expect(requiredGrade(b, emptyScenario, { kind: 'extra', id: 'x' }, 7)).toMatchObject({ status: 'invalid', problems: ['unknown_slot'] });
    expect(requiredGrade(b, scenario({ slot: 99 }), slot, 7)).toMatchObject({ status: 'required', grade: 7.99 });
    expect(requiredGrade(b, scenario({}, [extra('bad', null, 5, 0)]), slot, 7)).toMatchObject({ status: 'invalid', problems: ['invalid_weight'] });
  });

  it('matches an exhaustive search over every grid point for many generated profiles', () => {
    let seed = 20261212;
    const random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    const pick = <T,>(values: readonly T[]): T => values[Math.floor(random() * values.length)];
    let checked = 0;
    for (let run = 0; run < 160; run++) {
      const categories = pick([0, 1, 2, 3, 4]);
      const percents = categories === 0 ? null : (() => {
        const raw: number[] = Array.from({ length: categories }, (): number => pick([0, 5, 10, 20, 25, 40]));
        if (!raw.some(p => p > 0)) raw[0] = 10;
        const sum = raw.reduce((a, p) => a + p, 0);
        const scaled = raw.map(p => Math.floor(p * 100 / sum));
        scaled[scaled.findIndex(p => p > 0)] += 100 - scaled.reduce((a, p) => a + p, 0);
        expect(scaled.reduce((a, p) => a + p, 0)).toBe(100);
        return scaled;
      })();
      const r = rules(percents, pick([0, 1, 2, 3, 4]), { allowProvisional: random() < 0.5 });
      const group = () => percents ? Math.floor(random() * percents.length) : null;
      const entries = Array.from({ length: Math.floor(random() * 6) }, (_, i) =>
        grade(`g${i}`, group(), random() < 0.2 ? null : Math.round(random() * 1000) / 100, random() < 0.3 ? null : pick([0.5, 1, 2, 3.25])));
      const slotHere: Slot = random() < 0.5 ? { kind: 'pending', id: 'slot' } : { kind: 'extra', id: 'slot' };
      const b = base(r, slotHere.kind === 'pending' ? [...entries, grade('slot', group(), null, pick([null, 1, 2.5]))] : entries);
      const s = slotHere.kind === 'extra' ? scenario({}, [extra('slot', group(), null, pick([null, 1, 2.5]))]) : emptyScenario;
      const step = pick([0.01, 0.1, 0.25, 0.5, 1]);
      const target = Math.round(random() * 1000) / 100;
      const result: Requirement = requiredGrade(b, s, slotHere, target, step);
      const grid = Array.from({ length: Math.floor(10 / step + 1e-9) + 1 }, (_, k) => Math.round(k * step * 10_000) / 10_000);
      const averages = grid.map(x => averageWith(b, s, slotHere, x));
      if (averages[0] === null) { expect(result.status).toBe('unavailable'); continue; }
      for (let k = 1; k < averages.length; k++) expect(averages[k]!).toBeGreaterThanOrEqual(averages[k - 1]!); // monotone
      const first = averages.findIndex(a => a! >= target);
      if (first === 0) expect(result).toMatchObject({ status: 'reached', grade: 0 });
      else if (first === -1) expect(result).toMatchObject({ status: 'impossible', bestGrade: grid[grid.length - 1], bestAverage: averages[averages.length - 1] });
      else {
        expect(result).toMatchObject({ status: 'required', grade: grid[first], average: averages[first], belowGrade: grid[first - 1], belowAverage: averages[first - 1] });
        expect(averages[first]!).toBeGreaterThanOrEqual(target);
        expect(averages[first - 1]!).toBeLessThan(target);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(20);
  });

  it('proves minimality at the finest allowed precision (0.0001) for many targets', () => {
    const b = base(rules([60, 40], 2, { allowProvisional: true }), [grade('a', 0, 5.5, 2), grade('b', 0, 7.25, 1), grade('c', 1, 8), grade('slot', 1, null, 1.5)]);
    let checked = 0;
    for (let t = 0; t <= 1000; t += 7) {
      const target = t / 100;
      const result = requiredGrade(b, emptyScenario, slot, target);
      if (result.status !== 'required') continue;
      expect(averageWith(b, emptyScenario, slot, result.grade)!).toBeGreaterThanOrEqual(target);
      expect(averageWith(b, emptyScenario, slot, Math.round((result.grade - 0.0001) * 10_000) / 10_000)!).toBeLessThan(target);
      checked++;
    }
    expect(checked).toBeGreaterThan(20);
  });
});

describe('privacy: simulations stay in memory', () => {
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('does not use the network, browser storage, cookies or beacons', () => {
    const fetch = vi.fn();
    const beacon = vi.fn();
    vi.stubGlobal('fetch', fetch);
    vi.stubGlobal('navigator', { ...navigator, sendBeacon: beacon });
    const open = vi.spyOn(XMLHttpRequest.prototype, 'open');
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const cookie = document.cookie;
    const b = base(rules([50, 50], 2, { allowProvisional: true }), [grade('a', 0, 6), grade('slot', 1, null)]);
    simulateGrading(b, scenario({ slot: 9 }, [extra('x', 0, 7)]));
    requiredGrade(b, scenario({}, [extra('x', 0, 7)]), pendingSlot('slot'), 8);
    expect(fetch).not.toHaveBeenCalled();
    expect(beacon).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
    expect(document.cookie).toBe(cookie);
    expect(localStorage.length + sessionStorage.length).toBe(0);
  });
  it('only imports the engine and the contracts', () => {
    const imports = [...source.matchAll(/^import .* from '([^']+)';$/gm)].map(match => match[1]);
    expect(imports).toEqual(['./engine.ts', '../../shared/contracts/grading.ts']);
    expect(source).not.toMatch(/\b(fetch|XMLHttpRequest|localStorage|sessionStorage|indexedDB|sendBeacon|document\.cookie|WebSocket|postMessage)\b/);
  });
});

function pendingSlot(id: string): Slot { return { kind: 'pending', id }; }
