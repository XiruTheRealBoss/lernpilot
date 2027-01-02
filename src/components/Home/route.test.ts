import { describe, expect, it } from 'vitest';
import type { NormalizedTask } from '../../types';
import { drawRoute, headline, loadsOf, weekOf, type RouteDay, type UpcomingTest } from './route';

const now = new Date(2026, 11, 30, 12); // a Wednesday
/** A week written as lessons per day; `tests` as [day, subject]. */
const testsOf = (tests: [number, string][]) => [...tests].sort((a, b) => a[0] - b[0]).map(([days, subject], i): UpcomingTest => ({ key: `p${i}`, subject, days, moved: undefined, date: new Date(2026, 11, 30 + days) }));
const route = (perDay: number[], tests: [number, string][] = []) => weekOf(
  perDay.flatMap((n, day) => Array.from({ length: n }, (_, i) => ({ id: `${day}-${i}`, daysRemaining: day, urgency: day ? 'soon' : 'today' }) as NormalizedTask)), testsOf(tests), now);
const says = (perDay: number[], tests: [number, string][] = [], late = 0) => Object.values(headline(route(perDay, tests), late, testsOf(tests))).join(' | ');

describe('week route', () => {
  it('counts a lesson as 1 and a test as 2, and scales down a day with more than 4', () => {
    expect(loadsOf(route([1, 1, 0, 0, 0, 2, 2], [[6, 'Matemática']]))).toEqual([1, 1, 0, 0, 0, 2, 4]);
    expect(loadsOf(route([0, 3, 8], [[1, 'Física'], [3, 'Física'], [3, 'Química'], [7, 'Artes']]))).toEqual([0, 2.5, 4, 2, 0, 0, 0]);
    expect(loadsOf(route([1, 20])).slice(0, 2)).toEqual([0.6, 4]);
  });

  it('says what there is to do and which day is the busiest', () => {
    expect(says([1, 1, 0, 0, 0, 2, 2], [[6, 'Matemática']], 1)).toBe('Uma lição para hoje e uma atrasada | Terça é o dia mais cheio.');
    expect(says([3, 1], [], 2)).toBe('3 lições para hoje e 2 atrasadas | Hoje é o dia mais cheio.');
    expect(says([1])).toBe('Uma lição para hoje | O resto da semana está livre.');
    expect(says([], [], 1)).toBe('Uma lição atrasada | Nada mais para entregar até terça.');
    expect(says([0, 2, 2])).toBe('Nada para entregar hoje | Amanhã é um dos dias mais cheios.');
    expect(says([1, 1, 1, 1, 1, 1, 1])).toBe('Uma lição para hoje | Nenhum dia tem mais de uma lição.');
    expect(says([])).toBe('Sua semana está livre | Nenhuma lição e nenhuma prova até terça.');
    expect(says([], [[9, 'Física']])).toBe('Sua semana está livre | Nenhuma lição e nenhuma prova até terça. Próxima prova: Física, em 9 dias.');
    expect(says([], [[7, 'Física']])).toBe('Sua semana está livre | Nenhuma lição e nenhuma prova até terça. Próxima prova: Física, em 7 dias.');
    expect(says([2], [[0, 'Física']], 1)).toBe('Hoje tem prova de Física | 2 lições para hoje e uma atrasada.');
    expect(says([], [[0, 'Física'], [0, 'Artes']])).toBe('Hoje tem 2 provas | O resto da semana está livre.');
  });

  const drawn = (week: RouteDay[], screen: Parameters<typeof drawRoute>[1], letter: number) => drawRoute(week, screen, (text, px) => text.length * px * letter);

  const screens: Parameters<typeof drawRoute>[1][] = [
    ...[288, 328, 358, 700].flatMap((w) => [75, 180].map((h) => ({ w, side: 16, big: false, text: { w: 250, h } }))),
    { w: 358, side: 16, big: false, text: { w: 340, h: 300 }, zoom: 2 },
    ...[944, 1160].flatMap((w) => [140, 230].map((h) => ({ w, side: 103, big: true, text: { w: 390, h } }))),
  ];
  // One test per screen, so that none of them reaches the time limit on a slow machine.
  it.each(screens)('never lets a label touch another label, a mark or the edge: %j', (screen) => {
    const problems = new Set<string>();
    let seed = 7;
    const dice = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let i = 0; i < 1500; i++) {
      const names = ['Artes', 'Língua Portuguesa, Redação e Literatura Brasileira', 'Matemática'];
      const week = route(Array.from({ length: 7 }, () => [0, 0, 1, 2, 5][dice(5)]), Array.from({ length: dice(4) }, () => [dice(7), names[dice(3)]]));
      const r = drawn(week, screen, i % 2 ? 0.56 : 0.75); // 0.75: letters wider than the real ones, only to force collisions
      const marks = [...r.dots.map((d) => ({ x: d.x - 7, y: d.y - 7, w: 14, h: 14 })), ...r.pins.map((p) => ({ x: p.x - 13 * p.k, y: p.y - 36 * p.k, w: 26 * p.k, h: 36 * p.k })), { x: r.plane.x - 24, y: r.plane.y - 23, w: 48, h: 34 }];
      const boxes = [...r.labels, ...marks];
      r.labels.forEach((a, n) => {
        if (a.x < 0 || a.x + a.w > screen.w || a.y < 0 || a.y + a.h >= r.tabs) problems.add(`outside: ${a.text}`);
        for (const b of boxes.slice(n + 1)) if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) problems.add(`touches: ${a.text}`);
      });
      for (const label of r.labels) if (/^Prova de.*…/.test(label.text)) problems.add(`cut: ${label.text}`);
      for (const a of r.labels.filter((x) => x.raised)) {
        if (r.pins.filter((p) => a.x < p.x + 13 * p.k && p.x - 13 * p.k < a.x + a.w).length > 1) problems.add(`raised over another pin: ${a.text}`);
        for (const b of r.labels) if (b.y > a.y && a.x < b.x + b.w && b.x < a.x + a.w) problems.add(`raised over ${b.text}: ${a.text}`);
      }
      for (const label of r.labels.filter((x) => /^\d+( li|$)/.test(x.text))) if (!r.dots.some((d) => label.x < d.x + 12 && label.x + label.w > d.x - 12 && label.y + label.h < d.y)) problems.add(`not over its dot: ${label.text}`);
      if (i % 2 && !screen.zoom && r.labels.some((label) => label.kind === 'test') !== week.some((d) => d.tests.length)) problems.add('the last test has no name');
      if (![...r.dots, ...r.pins].every((d) => d.y < r.tabs && (screen.big ? d.x > screen.text.w || d.y > screen.text.h : d.y > screen.text.h))) problems.add('a mark over the title');
    }
    expect([...problems]).toEqual([]);
  });

  it('keeps every label of the approved week and ends the route at the test', () => {
    const r = drawn(route([1, 1, 0, 0, 0, 2, 2], [[6, 'Matemática']]), { w: 350, side: 20, big: false, text: { w: 252, h: 107 } }, 0.47);
    expect(r.labels.map((label) => label.text)).toEqual(['Prova de Matemática', '2 lições', '1 lição', 'Quanto mais alta a linha, mais cheio o dia']);
    expect(r.legs.some((leg) => leg.after)).toBe(false);
  });

  it('writes a count over its own day only, in words when every day has room and as a number everywhere when one has not', () => {
    const counts = (w: number) => drawn(route([1, 1, 2, 1, 1]), { w, side: 16, big: false, text: { w: 252, h: 107 } }, 0.5).labels.filter((label) => label.kind === 'stop').map((label) => label.text);
    expect(counts(700)).toEqual(['2 lições', '1 lição', '1 lição', '1 lição']);
    expect(counts(358)).toEqual(['2', '1', '1', '1']);
  });

  it('shortens the lessons at a pin before it drops them', () => {
    const r = drawn(route([5, 2, 1, 0, 2, 1], [[1, 'Física'], [2, 'Matemática']]), { w: 328, side: 16, big: false, text: { w: 252, h: 107 } }, 0.55);
    expect(r.labels.find((label) => label.kind === 'stop' && label.sub)?.sub).toBe('+2');
  });

  it('writes "+5" and never a cut "e 5…", on the name\'s own line where a second one has no room', () => {
    const text = { w: 252, h: 107 };
    for (const zoom of [1, 2]) for (let day = 1; day < 7; day++) for (const w of [288, 328, 358, 700]) {
      const r = drawn(route([1, 2, 1, 5, 5, 5, 5], [[day, 'Física'], [6, 'Matemática']]), { w, side: 16, big: false, text, zoom }, 0.55);
      expect(r.labels.map((label) => label.sub ?? '').filter((sub) => /\be [\d…]*…/.test(sub))).toEqual([]);
    }
    const low = drawn(route([1, 1, 5, 0, 1, 0, 0], [[2, 'Matemática']]), { w: 944, side: 80, big: true, text: { w: 820, h: 280 }, zoom: 2 }, 0.5);
    expect(low.labels.map((label) => label.text)).toContain('Prova de Matemática +5');
  });

  it('keeps the dashes off the head of every pin, also between tests on neighbouring days', () => {
    const inside: string[] = [];
    for (let a = 1; a < 6; a++) for (const load of [0, 1, 3, 5]) for (const w of [288, 358, 700]) {
      const r = drawn(route([1, 2, 1, 0, 0, 1, 2].map((n, i) => (i === a ? load : n)), [[a, 'Física'], [a + 1, 'Artes']]), { w, side: 16, big: false, text: { w: 252, h: 107 } }, 0.5);
      for (const leg of r.legs) {
        const [start, ...curves] = leg.d.slice(1).split('C').map((part) => part.split(/[ ,]/).map(Number));
        let [from, walked] = [start, 0];
        const shown = leg.dash.replace(' 9999', '').split(' ').reduce((sum, n) => sum + Number(n), 0);
        for (const [x1, y1, x2, y2, x, y] of curves) {
          let last = from;
          for (let n = 1; n <= 60; n++) {
            const [u, v] = [n / 60, 1 - n / 60];
            const at = [0, 1].map((k) => v ** 3 * from[k] + 3 * v * v * u * [x1, y1][k] + 3 * v * u * u * [x2, y2][k] + u ** 3 * [x, y][k]);
            walked += Math.hypot(at[0] - last[0], at[1] - last[1]);
            last = at;
            if (walked > -leg.offset && walked < shown - leg.offset && r.pins.some((pin) => Math.hypot(at[0] - pin.x, at[1] - pin.y + 23 * pin.k) < 13 * pin.k)) inside.push(`${a} ${load} ${w}`);
          }
          from = [x, y];
        }
      }
    }
    expect(inside).toEqual([]);
  });

  it('uses the short name of a test instead of standing over the day beside it', () => {
    const r = drawn(route([], [[3, 'Física'], [4, 'História'], [6, 'Artes']]), { w: 288, side: 16, big: false, text: { w: 252, h: 107 } }, 0.55);
    expect(r.labels.filter((label) => label.kind !== 'key').map((label) => label.text).sort()).toEqual(['Artes', 'História', 'Prova de Física']);
  });

  it('gives enlarged text more room and leaves out what does not fit', () => {
    const [normal, large] = [1, 2].map((zoom) => drawn(route([1, 1, 0, 0, 0, 2, 2], [[6, 'Matemática']]), { w: 358, side: 16, big: false, text: { w: 340, h: 300 }, zoom }, 0.5));
    expect(large.height - large.tabs).toBe(2 * (normal.height - normal.tabs));
    expect(large.labels.length).toBeLessThan(normal.labels.length);
    expect(large.labels.every((label) => label.x + label.w <= 358)).toBe(true);
  });

  it('keeps a day button at least 44 wide down to a 320 px screen', () => {
    for (const w of [288, 296, 328, 358]) expect(drawn(route([1]), { w, side: 16, big: false, text: { w: 252, h: 107 } }, 0.5).col).toBeGreaterThanOrEqual(44);
  });
});
