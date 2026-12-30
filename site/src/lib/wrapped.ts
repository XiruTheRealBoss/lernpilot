/**
 * "Seu ano" (Wrapped): the school year summed up in a few cards, computed on this device from the saved data.
 * Only cards that have data are returned: a missing number never becomes a "0" or a bad-news headline.
 * Prototype: opened from the demo only, see pages/Wrapped.tsx and wrapped-estudo.md.
 */
import { gradedSubjects, semesterStatus, yearAverage } from './boletim.ts'
import type { StudentData } from './types.ts'

export type WrappedCard =
  | { kind: 'intro' }
  | { kind: 'average'; value: number }
  | { kind: 'climb'; subject: string; from: number; to: number }
  | { kind: 'top'; subjects: { name: string; avg: number }[] }
  | { kind: 'exams'; count: number; best: number; bestSubject: string; stamps: { subject: string; code: string }[] }
  | { kind: 'presence'; value: number }
  | { kind: 'delivered'; count: number }
  | { kind: 'style'; title: string; why: string; tellsPresence?: boolean }
  | { kind: 'summary' }

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length

export function wrappedCards(d: StudentData): WrappedCard[] {
  const discs = gradedSubjects(d.boletim)
  const goal = d.study.goal
  const years = discs.map((x) => ({ name: x.name, avg: yearAverage(x, goal).media })).filter((x): x is { name: string; avg: number } => x.avg !== null)
  const cards: WrappedCard[] = [{ kind: 'intro' }]

  // the order is a real trip: departures board, passport control, take-off, cruise, window seat, baggage
  // only subjects at or above the goal: a low grade is never put on a "strongest" list
  const strong = years.filter((x) => x.avg >= goal).sort((a, b) => b.avg - a.avg)
  if (strong.length) cards.push({ kind: 'top', subjects: strong.slice(0, 3) })

  const exams = discs.flatMap((x) => x.provas.filter((p) => /^P\d+_/.test(p.code) && p.grade !== null).map((p) => ({ grade: p.grade!, subject: x.name, code: p.code })))
  if (exams.length) {
    const best = exams.reduce((a, b) => (b.grade > a.grade ? b : a))
    cards.push({ kind: 'exams', count: exams.length, best: best.grade, bestSubject: best.subject, stamps: exams.map(({ subject, code }) => ({ subject, code })) })
  }

  // biggest rise from the 1st to the 2nd semester; no card when nothing went up
  const climbs = discs
    .map((x) => ({ subject: x.name, from: semesterStatus(x, '1', goal).media, to: semesterStatus(x, '2', goal).media }))
    .filter((c): c is { subject: string; from: number; to: number } => c.from !== null && c.to !== null && c.to - c.from >= 0.1)
    .sort((a, b) => b.to - b.from - (a.to - a.from))
  if (climbs.length) cards.push({ kind: 'climb', ...climbs[0] })

  if (years.length) cards.push({ kind: 'average', value: mean(years.map((x) => x.avg)) })

  const presences = discs.map((x) => x.attendance?.presence).filter((p): p is number => typeof p === 'number')
  const presence = presences.length ? mean(presences) : null
  if (presence !== null) cards.push({ kind: 'presence', value: presence })

  // shortcut: Classroom only returns recent lessons and no delivery date; below 5 it would undersell the year (see the study)
  const delivered = d.tasks.filter((t) => t.delivered).length
  if (delivered >= 5) cards.push({ kind: 'delivered', count: delivered })

  // a fixed rule, never generated text; always something to be proud of
  const style =
    presence !== null && presence >= 95
      ? { title: 'Presença de ouro', why: 'Você quase não faltou.', tellsPresence: true }
      : climbs.length
        ? { title: 'Virada do ano', why: `Você subiu a média em ${climbs[0].subject}.` }
        : { title: 'Firme até o fim', why: 'Você chegou ao fim do ano.' }
  if (cards.length > 1) cards.push({ kind: 'style', ...style }, { kind: 'summary' })
  return cards
}
