import { ArrowRight, Plus } from 'lucide-react'
import { type FormEvent, useEffect, useState } from 'react'
import { Card, PageHead } from '@/components/ui-bits'
import { shortDate, todayIso } from '@/lib/dates'
import { DIFFICULTY, pointsError, TOPICS, topicName, topicScore } from '@/lib/progress'
import { addEvidence, removeEvidence, useStore } from '@/lib/store'
import type { Evidence } from '@/lib/types'
import { cn } from '@/lib/utils'

const field = 'min-h-12 w-full rounded-xl border border-line bg-white px-3 text-[14.5px] text-navy-950 outline-none placeholder:text-mute/70 focus:border-blue-400 focus:ring-4 focus:ring-blue-100'
const chip = 'inline-flex items-center rounded-full px-2.5 py-0.5 text-[12px] font-medium'
const num = (s: string) => Number(s.replace(',', '.'))
const percent = (share: number) => `${Math.round(share * 100)}%`

/** The form for one practice result. */
function NewResult({ onDone }: { onDone: () => void }) {
  const [topic, setTopic] = useState('')
  const [earned, setEarned] = useState('')
  const [max, setMax] = useState('')
  const [difficulty, setDifficulty] = useState('')
  const [date, setDate] = useState(todayIso())
  const [error, setError] = useState('')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const problem = earned.trim() && max.trim() ? pointsError(num(earned), num(max)) : 'Preencha os pontos feitos e o total.'
    setError(problem)
    if (problem) return
    addEvidence({
      eventId: crypto.randomUUID(),
      topicCode: topic || undefined,
      earnedPoints: num(earned),
      maxPoints: num(max),
      occurredAt: `${date}T12:00:00.000Z`, // the day is what matters; noon keeps it the same day in every timezone
      difficulty: (difficulty || undefined) as Evidence['difficulty'],
    })
    onDone()
  }
  return (
    <form onSubmit={submit} className="card animate-rise mb-6 space-y-3 p-5" aria-label="Registrar resultado">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <label className="block text-[13px] font-medium text-navy-900 lg:col-span-2">
          Tema
          <select autoFocus value={topic} onChange={(e) => setTopic(e.target.value)} className={cn(field, 'mt-1')}>
            <option value="">Sem tema definido</option>
            {TOPICS.map((t) => (
              <option key={t.code} value={t.code}>{t.name}</option>
            ))}
          </select>
        </label>
        <label className="block text-[13px] font-medium text-navy-900">
          Pontos feitos
          <input required inputMode="decimal" value={earned} onChange={(e) => setEarned(e.target.value)} placeholder="8" className={cn(field, 'mt-1')} />
        </label>
        <label className="block text-[13px] font-medium text-navy-900">
          Total de pontos
          <input required inputMode="decimal" value={max} onChange={(e) => setMax(e.target.value)} placeholder="10" className={cn(field, 'mt-1')} />
        </label>
        <label className="block text-[13px] font-medium text-navy-900">
          Dificuldade
          <select value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className={cn(field, 'mt-1')}>
            <option value="">Não sei</option>
            {Object.entries(DIFFICULTY).map(([id, label]) => (
              <option key={id} value={id}>{label}</option>
            ))}
          </select>
        </label>
        <label className="block text-[13px] font-medium text-navy-900 sm:col-span-2 lg:col-span-1">
          Dia
          <input required type="date" max={todayIso()} value={date} onChange={(e) => setDate(e.target.value)} className={cn(field, 'mt-1')} />
        </label>
      </div>
      {error && <p role="alert" className="text-[13.5px] font-medium text-red-700">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onDone} className="min-h-11 rounded-xl px-4 text-[13.5px] font-medium text-mute hover:text-navy-950">Cancelar</button>
        <button className="min-h-11 rounded-xl bg-navy-900 px-5 text-[13.5px] font-semibold text-white transition hover:bg-navy-800 active:translate-y-px">Salvar resultado</button>
      </div>
    </form>
  )
}

export default function Progresso() {
  const { data } = useStore()
  const [adding, setAdding] = useState(false)
  useEffect(() => {
    document.title = 'Meu progresso — Lernpilot'
  }, [])
  const list = [...data.study.evidence].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))

  return (
    <div>
      <PageHead
        eyebrow="Meu progresso"
        title="Como você está em cada tema"
        action={
          !adding && (
            <button onClick={() => setAdding(true)} className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-navy-900 px-4 text-sm font-semibold text-white transition hover:-translate-y-px hover:bg-navy-800 active:translate-y-0">
              <Plus className="h-4 w-4" aria-hidden="true" /> Registrar resultado
            </button>
          )
        }
      >
        Anote quanto você acertou em listas, simulados e exercícios de Matemática e veja o seu aproveitamento por tema. Você registra o que quiser e pode apagar quando quiser.
      </PageHead>
      {adding && <NewResult onDone={() => setAdding(false)} />}

      <h2 className="mb-3 text-[15px] font-semibold text-navy-950">Temas de Matemática</h2>
      <ul className="mb-8 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {TOPICS.map((t) => {
          const score = topicScore(list, t.code)
          return (
            <li key={t.code} className="card p-4">
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-medium text-navy-950">{t.name}</span>
                <span className={cn('font-display text-[20px] font-semibold', score ? 'text-navy-950' : 'text-mute/60')}>{score ? percent(score.share) : '—'}</span>
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-paper" aria-hidden="true">
                <div className={cn('h-full rounded-full', !score ? '' : score.share >= 0.7 ? 'bg-emerald-500' : score.share >= 0.5 ? 'bg-flame-400' : 'bg-red-500')} style={{ width: score ? percent(score.share) : 0 }} />
              </div>
              <p className="mt-2 text-[12.5px] text-mute">{score ? `${score.count} ${score.count === 1 ? 'resultado' : 'resultados'}` : 'Nenhum resultado ainda'}</p>
              {t.needs && (
                <p className="mt-2 inline-flex items-center gap-1 text-[12.5px] text-navy-800">
                  Vem depois de <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" /> {topicName(t.needs)}
                </p>
              )}
            </li>
          )
        })}
      </ul>

      <Card title="Seus resultados">
        {list.length === 0 ? (
          <p className="text-mute">Nenhum resultado registrado. Use “Registrar resultado” depois de corrigir uma lista ou um simulado.</p>
        ) : (
          <ul className="divide-y divide-line">
            {list.map((e) => (
              <li key={e.eventId} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-navy-950">{topicName(e.topicCode)}</span>
                  <span className="mt-0.5 block text-[12.5px] text-mute">
                    {shortDate(e.occurredAt.slice(0, 10))}
                    {e.difficulty ? ` · ${DIFFICULTY[e.difficulty]}` : ''}
                  </span>
                </span>
                <span className="font-display text-[16px] font-semibold text-navy-950">
                  {e.earnedPoints.toLocaleString('pt-BR')} de {e.maxPoints.toLocaleString('pt-BR')}
                </span>
                <span className={cn(chip, 'bg-paper text-navy-800')}>Anotado por você</span>
                <button onClick={() => window.confirm('Apagar este resultado?') && removeEvidence(e.eventId)} className="min-h-11 text-[13.5px] text-mute hover:text-red-700">Apagar</button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <p className="mt-6 max-w-[70ch] text-[13px] leading-relaxed text-mute">
        O percentual é a soma dos pontos que você fez dividida pelo total, só com o que você anotou aqui: não é nota oficial nem avaliação da escola. Os resultados ficam neste aparelho. O nível de domínio por tema e os resultados vindos do tutor e de testes diagnósticos ainda estão sendo definidos pelo time.
      </p>
    </div>
  )
}
