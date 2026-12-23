import { describe, expect, it } from 'vitest';
import type { GradingInput } from './engine';
import { neededGrade } from './neededGrade';
import { emptyScenario, requiredGrade } from './simulation';
import type { GradingRules } from '../../shared/contracts/grading';

// "Precisa de" (neededGrade) and the simulation (requiredGrade) answer different questions:
// one common grade for every open assessment vs. one chosen assessment. With exactly one open
// assessment and the same step they must agree, otherwise the app would show two numbers.
const scale = { min: 0, max: 10 };
const rules: GradingRules = { mode: 'direct', categories: [], scale, rounding: { places: 2, method: 'half-away-from-zero' },
  allowProvisional: true, missingWeight: 'equal' };
const grade = (id: string, value: number | null, weight: number): GradingInput => ({ id, value, weight, categoryId: null, scale });
const open = '99999999-9999-4999-8999-999999999999';

describe('Precisa de und Simulation stimmen bei einer offenen Prüfung überein', () => {
  it('liefert dieselbe Note, dasselbe „schon erreicht“ und dasselbe „unmöglich“', () => {
    let compared = 0;
    for (const known of [0, 2.5, 5, 6.3, 7.8, 10]) {
      for (const weight of [1, 2, 3]) {
        for (let tenth = 0; tenth <= 100; tenth += 7) {
          const target = tenth / 10;
          const entries = [grade('a', known, 1), grade(open, null, weight)];
          const needed = neededGrade({ rules, entries }, target, 0.1);
          const simulated = requiredGrade({ profileId: 'p', rules, entries }, emptyScenario, { kind: 'pending', id: open }, target, 0.1);
          if (needed.status === 'needed') expect(simulated).toMatchObject({ status: 'required', grade: needed.grade });
          else if (needed.status === 'guaranteed') expect(simulated.status).toBe('reached');
          else if (needed.status === 'impossible') expect(simulated).toMatchObject({ status: 'impossible', bestAverage: needed.bestAverage });
          else throw new Error(`unerwartet: ${needed.status}`);
          compared++;
        }
      }
    }
    expect(compared).toBeGreaterThan(200);
  });
});
