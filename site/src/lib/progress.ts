/**
 * "Meu progresso": the student's own practice results per maths topic. The catalogue and the record's fields follow
 * the team's Learning Analytics contract (LA1, src/shared/contracts/analytics.ts on main's side: schemaVersion 1,
 * subject mathematics, source manual), so these records can be sent to that API once it is online. Until then they
 * stay on this device, like the rest of the study area.
 */
import type { Evidence } from './types.ts'

/** The LA1 catalogue (learning_topics), in learning order; `needs` is its topic_dependencies. */
export const TOPICS: readonly { code: string; name: string; needs?: string }[] = [
  { code: 'fractions', name: 'Frações' },
  { code: 'powers', name: 'Potências' },
  { code: 'expressions', name: 'Expressões algébricas' },
  { code: 'linear-equations', name: 'Equações do 1º grau', needs: 'expressions' },
  { code: 'roots', name: 'Raízes' },
  { code: 'quadratic-equations', name: 'Equações do 2º grau' },
  { code: 'quadratic-functions', name: 'Funções quadráticas', needs: 'quadratic-equations' },
]
export const topicName = (code?: string) => TOPICS.find((t) => t.code === code)?.name ?? 'Sem tema'

export const DIFFICULTY = { introductory: 'Fácil', intermediate: 'Média', advanced: 'Difícil' } as const

/** Why the points cannot be saved, or '' when they can: the contract's limits (0 to max, max above 0, up to 1,000,000, 4 decimals). */
export const pointsError = (earned: number, max: number) => {
  const fine = (n: number) => Number.isFinite(n) && n >= 0 && n <= 1_000_000 && Number(n.toFixed(4)) === n
  if (!fine(earned) || !fine(max)) return 'Use números de 0 a 1.000.000, com até 4 casas decimais.'
  if (max <= 0) return 'O total de pontos precisa ser maior que zero.'
  if (earned > max) return 'Os pontos feitos não podem passar do total.'
  return ''
}

/** Share of the points earned in a topic's records (0 to 1), or null with no records. Not a mastery level: the team has not defined one yet. */
export const topicScore = (list: Evidence[], code: string) => {
  const mine = list.filter((e) => e.topicCode === code)
  const max = mine.reduce((sum, e) => sum + e.maxPoints, 0)
  return mine.length ? { count: mine.length, share: mine.reduce((sum, e) => sum + e.earnedPoints, 0) / max } : null
}
