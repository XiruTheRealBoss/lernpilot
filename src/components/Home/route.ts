/** The week's route on top of Início: what each of the 7 days holds, the sentences, and where the line and its labels go. */
import type { NormalizedTask } from '../../types';
import { locale, t } from '../../i18n';
import { subjectName } from '../../i18n/subjects';
import { examDate, isPlanned, looksLikeTest, type TestEvent } from '../../hooks/useStudy';
import { getDaysRemaining } from '../../utils/dateUtils';

export interface RouteDay { date: Date; tasks: NormalizedTask[]; tests: UpcomingTest[]; work: number }

/** Tests the student added and tests found in the lessons, nearest first. `moved`: days until the other day that lesson or notice gives now. `task` is the open lesson or notice each one came from. */
export function upcomingTests(tests: TestEvent[], pending: NormalizedTask[], now: Date) {
  const candidates: Array<{ key: string; subject: string; date: Date; task?: NormalizedTask }> = [];
  for (const test of tests) {
    const date = examDate(test.date);
    if (date && (getDaysRemaining(date, now) ?? -1) >= 0) {
      candidates.push({ key: test.id, subject: test.subject, date, task: pending.find((task) => task.id === test.sourceTaskId) });
    }
  }
  for (const task of pending) {
    if (!isPlanned(task, tests, now) && looksLikeTest(task) && task.dueDate && (getDaysRemaining(task.dueDate, now) ?? -1) >= 0) {
      candidates.push({ key: task.id, subject: task.courseName, date: task.dueDate, task });
    }
  }
  return candidates.sort((a, b) => a.date.getTime() - b.date.getTime()).map((test) => {
    const [days, source] = [getDaysRemaining(test.date, now)!, getDaysRemaining(test.task?.dueDate ?? null, now)];
    return { ...test, days, moved: source !== null && source >= 0 && source !== days ? source : undefined };
  });
}

export type UpcomingTest = ReturnType<typeof upcomingTests>[number];
/** Says it when the lesson or notice of a planned test names another day still to come. */
export const movedText = ({ moved: days, task }: UpcomingTest) => days !== undefined && (task?.fromAnnouncement ? t('No aviso: {when}', { when: relDay(days) }) : t('Na lição: {when}', { when: relDay(days) }));
export const pickNextTest = (tests: TestEvent[], pending: NormalizedTask[], now: Date) => upcomingTests(tests, pending, now)[0] ?? null;

/** Seven days from today on. A pending lesson weighs 1 and a test 2; late lessons are not on the route. */
export const weekOf = (pending: NormalizedTask[], tests: UpcomingTest[], now: Date): RouteDay[] =>
  Array.from({ length: 7 }, (_, offset) => {
    const day = {
      date: new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset),
      tasks: pending.filter((task) => task.daysRemaining === offset && task.urgency !== 'overdue'),
      tests: tests.filter((test) => test.days === offset),
    };
    return { ...day, work: day.tasks.length + 2 * day.tests.length };
  });

const format = (date: Date, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale(), options).format(date);
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
/** "ter" */
export const shortWeekday = (date: Date) => format(date, { weekday: 'short' }).replace('.', '');
/** "T", where even the short name has no room */
export const initial = (date: Date) => format(date, { weekday: 'narrow' });
/** "terça": the weekday as people say it. */
export const weekdayName = (date: Date) => format(date, { weekday: 'long' }).replace('-feira', '');
/** "Terça, 5 de janeiro" */
export const dayTitle = (date: Date) => capital(format(date, { weekday: 'long', day: 'numeric', month: 'long' }).replace('-feira', ''));

/** The height of each day, 0 to 4. In a week fuller than that the fullest day is 4 and the others keep their share, so the highest point is always the day the sentence names. */
export const loadsOf = (week: RouteDay[]) => {
  const most = Math.max(4, ...week.map((d) => d.work));
  return week.map((d) => d.work && Math.max(0.6, (d.work * 4) / most));
};

export const lessons = (n: number) => (n === 1 ? t('{n} lição', { n }) : t('{n} lições', { n }));
export const testName = (test: UpcomingTest) => t('Prova de {subject}', { subject: test.subject });

const lessonsTitle = (n: number, late: number) => {
  if (n && late) {
    if (n === 1) return late === 1 ? t('Uma lição para hoje e uma atrasada') : t('Uma lição para hoje e {late} atrasadas', { late });
    return late === 1 ? t('{n} lições para hoje e uma atrasada', { n }) : t('{n} lições para hoje e {late} atrasadas', { n, late });
  }
  if (n) return n === 1 ? t('Uma lição para hoje') : t('{n} lições para hoje', { n });
  return late === 1 ? t('Uma lição atrasada') : t('{n} lições atrasadas', { n: late });
};

const busiest = (week: RouteDay[], late: number) => {
  const most = Math.max(...week.map((d) => d.work));
  if (most === 0) return late ? t('Nada mais para entregar até {day}.', { day: weekdayName(week[6].date) }) : t('Nenhuma lição e nenhuma prova até {day}.', { day: weekdayName(week[6].date) });
  if (week.every((d, i) => !i === d.work > 0)) return t('O resto da semana está livre.');
  if (most === 1) return t('Nenhum dia tem mais de uma lição.');
  const at = week.findIndex((d) => d.work === most);
  const day = weekdayName(week[at].date);
  if (week.filter((d) => d.work === most).length > 1) {
    return at === 0 ? t('Hoje é um dos dias mais cheios.') : at === 1 ? t('Amanhã é um dos dias mais cheios.') : capital(t('{day} é um dos dias mais cheios.', { day }));
  }
  return at === 0 ? t('Hoje é o dia mais cheio.') : at === 1 ? t('Amanhã é o dia mais cheio.') : capital(t('{day} é o dia mais cheio.', { day }));
};

/** "amanhã", "em 3 dias" */
export const relDay = (days: number) => new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' }).format(days, 'day');
/** Tests planned for another day than the one this week that their lesson or notice gives now, nearest first. */
export const movedInto = (tests: UpcomingTest[]) => tests.filter((test) => test.moved !== undefined && test.moved <= 6).sort((a, b) => a.moved! - b.moved!);
const check = (moved: UpcomingTest[]) => {
  if (moved.length > 1) return t('Confira estas provas. Na lição ou no aviso: {list}.', { list: moved.map((test) => `${subjectName(test.subject)}, ${relDay(test.moved!)}`).join('; ') });
  const values = { subject: moved[0].subject, when: relDay(moved[0].moved!) };
  return moved[0].task?.fromAnnouncement ? t('Confira a prova de {subject}: no aviso, ela é {when}.', values) : t('Confira a prova de {subject}: na lição, ela é {when}.', values);
};

/** The title says what there is to do; the short line under it, a test to check or the busiest day, and a test that is close but not on the route yet. */
export const headline = (week: RouteDay[], late: number, tests: UpcomingTest[]) => {
  const { tasks, tests: today } = week[0];
  const homework = tasks.length + late > 0;
  const moved = movedInto(tests);
  const title = today.length > 1 ? t('Hoje tem {n} provas', { n: today.length })
    : today.length ? t('Hoje tem prova de {subject}', { subject: today[0].subject })
      : homework ? lessonsTitle(tasks.length, late)
        : moved.length && (moved[0].moved === 0 || week.every((day) => !day.work)) ? moved.length > 1 ? t('{n} provas podem ter mudado de dia', { n: moved.length }) : t('Uma prova pode ter mudado de dia')
        : week.some((day) => day.work) ? t('Nada para entregar hoje') : t('Sua semana está livre');
  const next = tests[0];
  return {
    title,
    sub: [
      today.length && homework ? `${lessonsTitle(tasks.length, late)}.` : !moved.length && busiest(week, late),
      moved.length > 0 && check(moved),
      !moved.includes(next) && next?.days > 6 && next.days <= 14 && t('Próxima prova: {name}, em {n} dias.', { name: subjectName(next.subject), n: next.days }),
    ].filter(Boolean).join(' '),
  };
};

// ---- Drawing. Pixels, from the top left corner of the route; `side` is what is left of the screen on each side ----
/** `zoom` is how much larger than designed the browser draws the text. */
export type RouteSize = { w: number; side: number; big: boolean; text: { w: number; h: number }; zoom?: number };
type Measure = (text: string, px: number, bold: boolean) => number;
type Box = { x: number; y: number; w: number; h: number };
export type RouteLabel = Box & { kind: 'test' | 'stop' | 'key'; text: string; sub?: string; align: 'left' | 'center' | 'right'; /** Higher up than right over its own pin. */ raised?: boolean };
export const TABS = 60;

/** The same sums as d3.curveMonotoneX: no step, and never above the height of the day. */
const slopes = (p: number[][]) => {
  const g = p.slice(1).map((q, i) => (q[1] - p[i][1]) / (q[0] - p[i][0]));
  return p.map((_, i) => (i && i < g.length && g[i - 1] * g[i] > 0 ? (2 * g[i - 1] * g[i]) / (g[i - 1] + g[i]) : 0));
};

export function drawRoute(week: RouteDay[], { w, side, big, text, zoom = 1 }: RouteSize, measure: Measure) {
  const loads = loadsOf(week);
  const free = loads.every((v) => !v);
  const end = week.map((d) => d.tests.length > 0).lastIndexOf(true); // the route ends at the last test; with none, or only today's, it goes on past the screen
  const [k, pinK] = big ? [1.15, 1.3] : [week[1].tests.length ? 0.78 : 0.95, 1];
  const out = Math.max(2, Math.min(308 - w, 2 * side) / 2); // the day buttons go this far past the margins: their gap, and on the narrowest phones what 44px each still needs
  const col = (w + 2 * out) / 7;
  const px = (i: number) => col * (i + 0.5) - out;

  // on a phone the route comes under the text; on a wide screen it climbs beside it, and the days under the text stay below it
  let floor = big ? 244 : text.h + (free ? 130 : 207); // a free week needs no sky to climb
  let top = big ? 66 : text.h + 89;
  if (!big && !free) {
    // a light week does not reach the top: bring the route up to the text instead of leaving the sky empty
    const unused = Math.min(2, 4 - Math.max(...loads)) * 29;
    floor -= unused;
    top -= unused;
  }
  if (big) {
    const under = week.flatMap((d, i) => (px(i - 1) < text.w + 10 ? [{ v: loads[i], roof: text.h + (d.tests.length ? (i ? 60 : 98) : 40) }] : []));
    floor = Math.max(floor, ...under.map(({ v, roof }) => roof + 22 * v));
    top = Math.max(top, ...under.map(({ v, roof }) => (v ? floor - ((floor - roof) * 4) / v : 0)));
  }
  const tabs = floor + (big ? 26 : 22);
  const height = tabs + TABS * zoom;
  const p = loads.map((v, i) => [px(i), free ? floor - 45 : floor - ((floor - top) * v) / 4]);
  if (end <= 0) p.push([w + side + 10, p[6][1]]);

  // the curve, also as points, to measure its dashes and to keep labels off it
  const path = [[p[0][0] + 22 * k, p[0][1]], ...p.slice(1)]; // it leaves the plane at its nose
  const m = slopes(path);
  const pieces = path.slice(1).map((q, i) => {
    const [a, dx] = [path[i], (q[0] - path[i][0]) / 3];
    const [y1, y2] = [a[1] + dx * m[i], q[1] - dx * m[i + 1]];
    const points = Array.from({ length: 25 }, (_, n) => {
      const [u, v] = [n / 24, 1 - n / 24];
      return [a[0] + 3 * dx * u, v ** 3 * a[1] + 3 * v * v * u * y1 + 3 * v * u * u * y2 + u ** 3 * q[1]];
    });
    return { d: `C${a[0] + dx},${y1} ${q[0] - dx},${y2} ${q[0]},${q[1]}`, points };
  });
  const last = end <= 0 ? 7 : Math.max(end, loads.map((v) => v > 0).lastIndexOf(true));
  const stops = p.map((_, i) => i).filter((i) => i <= last && (!i || i === last || i === end || loads[i]));
  const trim = (i: number) => (!i ? 5 * k + 6 : i > 6 ? 0 : week[i].tests.length ? 9 : loads[i] ? 14 : 0);
  const [hx, hy] = p[0];
  const pins = week.flatMap((d, i) => (d.tests.length ? [{ i, x: p[i][0], y: i ? p[i][1] : hy - 24.5 * k - 12, k: i === end ? pinK : pinK * 0.8 }] : []));
  const lengths = (points: number[][]) => points.slice(1).map((q, i) => Math.hypot(q[0] - points[i][0], q[1] - points[i][1]));
  const sum = (all: number[]) => all.reduce((x, y) => x + y, 0);
  /** How far a leg stays off its end: as designed, or until it is out of the head of a pin it climbs past. */
  const gap = (i: number, points: number[][]) => {
    const pin = i ? pins.find((q) => q.i === i) : undefined;
    const inside = pin ? points.map(([x, y]) => Math.hypot(x - pin.x, y - pin.y + 23 * pin.k) < 13 * pin.k + 5).lastIndexOf(true) : -1;
    return Math.max(trim(i), sum(lengths(points.slice(0, inside + 2))));
  };
  const legs = stops.slice(1).flatMap((b, j) => {
    const a = stops[j];
    const line = pieces.slice(a, b);
    const points = line.flatMap((x) => x.points);
    const from = gap(a, points);
    const length = sum(lengths(points)) - from - gap(b, [...points].reverse());
    if (length < 4) return [];
    const after = end > 0 && a >= end; // past the last test there is no route, only a thin line that keeps the days readable; with the test today the line is still the week ahead
    const n = after ? 1 : Math.max(1, Math.round((length + 7) / 15)); // each leg starts and ends with a whole dash
    const dash = n < 2 ? `${length} 9999` : `${Array(n).fill(8).join(` ${(length - 8 * n) / (n - 1)} `)} 9999`;
    return [{ d: `M${path[a]}${line.map((x) => x.d).join('')}`, dash, offset: -from, after }];
  });

  const dots = week.flatMap((d, i) => (i && d.tasks.length && !d.tests.length ? [{ i, x: p[i][0], y: p[i][1] }] : []));
  const stems = week.flatMap((d, i) => (i && loads[i] ? [{ x: p[i][0], y: p[i][1] + (d.tests.length ? 8 : 12), to: tabs - 8, test: d.tests.length > 0 }] : []));

  // ---- Labels: each one takes the first place where it touches nothing; a longer text gives way to a shorter one, then to none
  const taken: Box[] = [
    { x: hx - 24 * k, y: hy - 25 * k, w: 50 * k, h: 39 * k },
    ...pins.map((q) => ({ x: q.x - 13 * q.k, y: q.y - 36 * q.k, w: 26 * q.k, h: 36 * q.k })),
    ...dots.map((q) => ({ x: q.x - 7, y: q.y - 7, w: 14, h: 14 })),
    ...stems.map((q) => ({ x: q.x - 1, y: q.y, w: 2, h: q.to - q.y })),
    ...(big ? [{ x: 0, y: 0, w: text.w + 24, h: text.h }] : []),
  ];
  const line = [[-side, hy], [0, hy], [hx / 2, hy], ...pieces.slice(0, last).flatMap((x) => x.points)];
  const labels: RouteLabel[] = [];
  const crosses = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w;
  const fits = (b: Box, more: Box[] = []) =>
    b.x >= 0 && b.x + b.w <= w && b.y >= (big ? 6 : text.h + 4) && b.y + b.h <= tabs - 4 &&
    [...taken, ...more].every((o) => b.x >= o.x + o.w + 5 || o.x >= b.x + b.w + 5 || b.y >= o.y + o.h + 3 || o.y >= b.y + b.h + 3) &&
    labels.every((o) => !o.raised || b.y < o.y || !crosses(b, o)) &&
    line.every(([x, y]) => x < b.x - 2 || x > b.x + b.w + 2 || y < b.y - 3 || y > b.y + b.h + 3);
  const place = (options: RouteLabel[]) => {
    const box = options.find((option) => fits(option));
    if (!box) return;
    taken.push(box);
    labels.push(box);
  };
  const inside = (x: number, width: number) => Math.min(Math.max(x, 0), w - width);
  /** Over the point, or at either side of it. */
  const over = (x: number, width: number) => {
    const at = inside(x - width / 2, width);
    return { x: at, align: at === x - width / 2 ? ('center' as const) : x > w / 2 ? ('right' as const) : ('left' as const) };
  };
  const cut = (full: string, size: number, bold: boolean, max: number) => {
    const s = full.slice(0, 200); // wider than any screen here; letter by letter from 20,000 stops the page for half a minute
    if (measure(s, size, bold) <= max) return s;
    let n = s.length;
    while (n > 1 && measure(`${s.slice(0, n).trimEnd()}…`, size, bold) > max) n--;
    const word = s.lastIndexOf(' ', n); // rather a whole word than half of one
    return `${s.slice(0, word > n * 0.6 ? word : n).replace(/[\s,;:]+$/, '')}…`;
  };

  const size = (big ? 14 : 13) * zoom;
  /** A text over every day's own dot, centred or to the side the line does not climb to. All or none, so no day looks empty. */
  const count = (text: (n: number) => string, asides: number[], lifts: number[]) => {
    const boxes: RouteLabel[] = [];
    for (const { i, x, y } of [...dots].sort((a, b) => loads[b.i] - loads[a.i])) {
      const label = { kind: 'stop' as const, text: text(week[i].tasks.length), h: size * 1.2 };
      const width = Math.ceil(measure(label.text, size, true)) + 1;
      const box = lifts.flatMap((lift) => asides.flatMap((aside) => ([['center', x - width / 2], ['right', x + 3 - width - aside], ['left', x - 3 + aside]] as const)
        .map(([align, left]) => ({ ...label, w: width, align, x: inside(left, width), y: y - 12 - label.h - lift })))).find((o) => fits(o, boxes));
      if (!box) return [];
      boxes.push(box);
    }
    return boxes;
  };
  // the numbers keep their places while the pins get names; then words take over, if every day has room for them
  const numbers = count(String, [0, 5, 9], [0, 10, 20, 30, 40]);
  taken.push(...numbers);

  for (const pin of [...pins].reverse()) {
    const { tasks, tests } = week[pin.i];
    const main = pin.i === end;
    const kind = main ? ('test' as const) : ('stop' as const); // the last test is the destination and gets the large label
    const [size, small] = (main ? (big ? [18, 14] : [15, 13]) : big ? [14, 14] : [13, 13]).map((n) => n * zoom);
    const name = tests.length > 1 ? t('{n} provas', { n: tests.length }) : testName(tests[0]);
    const subject = tests.length > 1 ? name : subjectName(tests[0].subject); // the pin already says it is a test
    const list = tests.length > 1 && tests.map((test) => subjectName(test.subject)).join(', ');
    const plus = tasks.length ? `+${tasks.length}` : '';
    const more = [list, tasks.length > 0 && (tasks.length === 1 ? t('e {n} lição', { n: 1 }) : t('e {n} lições', { n: tasks.length }))].filter(Boolean).join(' ');
    const texts = [w, 320, 240, 180, 130].map((max) => ({ text: measure(name, size, true) <= max ? name : cut(subject, size, true, max), sub: !more || measure(more, small, false) <= max ? more : [list && cut(list, small, false, max - measure(` ${plus}`, small, false)), plus].filter(Boolean).join(' ') }));
    const short = tests.length > 1 ? t('Prova') : cut(subject, size, true, 130);
    const sizes = (choices: { text: string; sub?: string }[]) => choices.map((x) => {
      const width = Math.ceil(Math.max(measure(x.text, size, true), x.sub ? measure(x.sub, small, false) : 0)) + 1;
      const label = { ...x, kind, w: width, h: size * 1.2 + (x.sub ? small * 1.3 : 0) };
      const above = pin.y - (main && big ? 39 : 41) * pin.k - label.h;
      const middle = pin.y - (big ? 21.5 : 23) * pin.k - label.h / 2;
      const reach = 13 * pin.k + 10;
      const up = { ...label, ...over(pin.x, width), y: above };
      // over another day's pin, or raised over another day's count or name, it would read as that day's
      const alone = !pins.some((q) => q.i !== pin.i && crosses(up, { x: q.x - 13 * q.k, y: 0, w: 26 * q.k, h: 0 }));
      const lifted = alone ? [12, 24, 36, 48, 72, 96].map((n) => ({ ...up, y: above - n, raised: true })).filter((b) => ![...numbers, ...labels].some((o) => o.y > b.y && crosses(b, o))) : [];
      const right = { ...label, x: pin.x + reach, y: middle, align: 'left' as const };
      const left = { ...label, x: pin.x - reach - 1 - width, y: middle, align: 'right' as const };
      return {
        near: (!pin.i ? [right, up] : big && main ? [left, right, up] : [up, left, right]).filter((b) => alone || b !== up),
        // under the pin, beside its stem; or higher up in the same column
        far: [{ ...right, x: pin.x + 8, y: pin.y + 12 }, { ...left, x: pin.x - 8 - width, y: pin.y + 12 }, ...lifted],
      };
    });
    const names = [...texts.map((x) => x.text), short];
    // the lessons of the day are worth more than a place right at the pin
    place([
      sizes([...texts, { text: short, sub: texts[4].sub }]),
      plus ? sizes(names.map((text) => ({ text, sub: plus }))) : [],
      plus ? sizes(names.map((text) => ({ text: `${text} ${plus}` }))) : [], // where a second line has no room
      sizes([...names, t('Prova')].map((text) => ({ text }))),
    ].flatMap((o) => [...o.flatMap((x) => x.near), ...o.flatMap((x) => x.far)]));
  }

  if (numbers.length) taken.splice(taken.indexOf(numbers[0]), numbers.length);
  const words = count(lessons, [0], [0, 10]);
  taken.push(...(words.length ? words : numbers));
  labels.push(...(words.length ? words : numbers));

  if (!free) {
    const key = t('Quanto mais alta a linha, mais cheio o dia');
    const all = Math.ceil(measure(key, 13 * zoom, false)) + 1;
    const box = { kind: 'key' as const, text: key, w: big ? all : Math.ceil(all * 0.6), h: (big ? 17 : 34) * zoom };
    const valley = [3, 4, 3.5, 2, 2.5, 5, 4.5].map((i) => ({ ...box, align: 'center' as const, x: px(i) - box.w / 2, y: floor - 17 - box.h }));
    place(big ? valley : [{ ...box, align: 'left', x: 0, y: hy - 72 }, ...valley]);
  }

  return { height, tabs, out, col, solid: `M${-side} ${hy}H${hx - 22 * k - 7}`, legs, stems, dots, pins, plane: { x: hx, y: hy, k }, labels, tops: p.slice(0, 7).map((q) => q[1]) };
}
