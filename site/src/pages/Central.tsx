import { ArrowUp } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { SyncButton, timeAgo } from '@/components/sync-button'
import { Card, Empty, MaybeLink, SourceChip, TextLink } from '@/components/ui-bits'
import { ask, type Answer } from '@/lib/assistant'
import { addDays, diffDays, longDate, shortDate, todayIso } from '@/lib/dates'
import { dueOn, eventsOn, hasAnyData, lateTasks, recentNotices, subjectRows, upcomingExams } from '@/lib/stats'
import { useStore } from '@/lib/store'
import { kindLabel } from '@/lib/types'
import { cn } from '@/lib/utils'

const QUICK = ['O que tem para amanhã?', 'Quando são minhas provas?', 'Como estão minhas notas?', 'Quantas faltas eu tenho?']

export default function Central() {
  const { profile, data, demo } = useStore()
  const today = todayIso()
  const tomorrow = addDays(today, 1)
  const [q, setQ] = useState('')
  const [answer, setAnswer] = useState<(Answer & { q: string }) | null>(null)

  useEffect(() => {
    document.title = 'Minha central — Lernpilot'
  }, [])

  const first = (profile?.name ?? '').split(' ')[0]
  const any = hasAnyData(data)
  const rows = subjectRows(data)
  const low = rows.filter((r) => r.avg < 6)
  const exams = upcomingExams(data, today, 60)
  const exams14 = exams.filter((e) => diffDays(e.date, today) <= 14)
  const late = lateTasks(data, today)
  const notices = recentNotices(data, 4)
  const tomorrowTasks = dueOn(data, tomorrow)
  const tomorrowEvents = eventsOn(data, tomorrow).filter((e) => !e.isExam)
  const todayEvents = eventsOn(data, today)
  const { lyceum, google } = data.connections

  const submit = (text: string) => {
    if (!text.trim()) return
    setAnswer({ ...ask(text, data, today), q: text })
    setQ('')
  }
  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    submit(q)
  }

  return (
    <div className="space-y-6">
      {/* Greeting on the page itself: no banner, gradient or glow */}
      <section className="border-b border-line pb-6">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="text-[14px] font-medium text-mute first-letter:uppercase">{longDate(today)}</p>
            <h1 className="mt-1 font-display text-4xl font-semibold text-navy-950 sm:text-5xl">Olá, {first || 'aluno'}.</h1>
            <p className="mt-2 max-w-lg text-[16px] text-navy-800">
              {!any
                ? 'Conecte o Lyceum ou o Google para a sua semana aparecer aqui.'
                : tomorrowTasks.length
                  ? `Amanhã você tem ${tomorrowTasks.length} ${tomorrowTasks.length === 1 ? 'entrega' : 'entregas'}${exams14.length ? ` e ${exams14.length} ${exams14.length === 1 ? 'prova' : 'provas'} nas próximas duas semanas` : ''}.`
                  : exams14.length
                    ? `Nada para amanhã. ${exams14.length} ${exams14.length === 1 ? 'prova' : 'provas'} nas próximas duas semanas.`
                    : 'Nada para amanhã e nenhuma prova nas próximas duas semanas.'}
            </p>
            {demo && (
              <Link to="/wrapped" className="mt-3 inline-flex min-h-11 items-center rounded-lg bg-flame-500 px-4 text-sm font-semibold text-white hover:bg-flame-600">
                Ver seu ano letivo (prévia)
              </Link>
            )}
            {(lyceum || google) && (
              <p className="mt-2 text-[13px] text-mute">
                Atualizado: {[lyceum && `Lyceum ${timeAgo(lyceum.syncedAt)}`, google && `Google ${timeAgo(google.syncedAt)}`].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>
          {any ? (
            <SyncButton />
          ) : (
            <Link to="/conexoes" className="inline-flex min-h-11 items-center rounded-lg bg-navy-900 px-5 text-sm font-semibold text-white transition-colors hover:bg-navy-800">
              Conectar contas
            </Link>
          )}
        </div>
      </section>

      {/* Only what needs attention, as plain links; nothing when all is fine */}
      {(low.length > 0 || late.length > 0) && (
        <p className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-2xl border border-flame-400/40 bg-flame-100/60 px-5 py-3 text-[15px] text-navy-950" role="status">
          <span className="font-semibold">Atenção:</span>
          {low.length > 0 && (
            <Link to="/notas" className="underline underline-offset-4 hover:text-flame-600">
              {low.length} {low.length === 1 ? 'matéria abaixo' : 'matérias abaixo'} de 6
            </Link>
          )}
          {late.length > 0 && (
            <Link to="/tarefas" className="underline underline-offset-4 hover:text-flame-600">
              {late.length} {late.length === 1 ? 'lição atrasada' : 'lições atrasadas'}
            </Link>
          )}
        </p>
      )}

      {!any && (
        <Empty title="Sua central está vazia" to="/conexoes">
          Ela se enche sozinha quando você entra com o Lyceum (boletim, faltas, avisos) ou com o Google (Classroom, Agenda, Docs e Slides).
        </Empty>
      )}

      {any && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.6fr_1fr]">
          <div className="space-y-6">
            <Card title="Amanhã" action={<TextLink to="/tarefas">Ver lições</TextLink>}>
              {tomorrowTasks.length + tomorrowEvents.length === 0 ? (
                <p className="text-sm text-mute">Nada marcado para {longDate(tomorrow)}.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {tomorrowTasks.map((t) => (
                    <li key={t.id} className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
                      <div className="min-w-0">
                        <MaybeLink url={t.url} className="block font-medium text-navy-950">{t.title}</MaybeLink>
                        <p className="mt-0.5 text-[13px] text-mute">
                          {kindLabel[t.kind]} · {t.subject}
                        </p>
                      </div>
                      <SourceChip source={t.source} />
                    </li>
                  ))}
                  {tomorrowEvents.map((e) => (
                    <li key={e.id} className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
                      <div className="min-w-0">
                        <MaybeLink url={e.url} className="block font-medium text-navy-950">{e.title}</MaybeLink>
                        <p className="mt-0.5 text-[13px] text-mute">Evento{e.time ? ` às ${e.time}` : ''}</p>
                      </div>
                      <SourceChip source={e.source} />
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card title="Próximas provas" action={<TextLink to="/provas">Ver todas</TextLink>}>
              {exams.length === 0 ? (
                <p className="text-sm text-mute">Nenhuma prova encontrada no Classroom, na Agenda ou no Lyceum para os próximos 60 dias.</p>
              ) : (
                <ul className="space-y-2.5">
                  {exams.slice(0, 5).map((e) => {
                    const n = diffDays(e.date, today)
                    return (
                      <li key={e.id} className="flex items-center gap-4 rounded-2xl border border-line p-3">
                        <span className={cn('grid h-14 w-14 shrink-0 place-items-center rounded-xl text-center leading-none', n <= 3 ? 'bg-flame-500 text-white' : 'bg-navy-900 text-white')}>
                          <span>
                            <span className="block font-display text-xl font-semibold">{n === 0 ? 'hoje' : n}</span>
                            {n > 0 && <span className="text-[11px] opacity-80">{n === 1 ? 'dia' : 'dias'}</span>}
                          </span>
                        </span>
                        <div className="min-w-0 flex-1">
                          <MaybeLink url={e.url} className="block truncate font-medium text-navy-950">{e.title}</MaybeLink>
                          <p className="mt-0.5 text-[13px] text-mute">
                            {shortDate(e.date)}
                            {e.time ? ` às ${e.time}` : ''}
                            {e.subject ? ` · ${e.subject}` : ''}
                          </p>
                        </div>
                        <SourceChip source={e.source} className="hidden sm:inline-flex" />
                      </li>
                    )
                  })}
                </ul>
              )}
            </Card>

            {todayEvents.length > 0 && (
              <Card title="Hoje na agenda">
                <ul className="space-y-2">
                  {todayEvents.map((e) => (
                    <li key={e.id} className="flex items-center gap-3 text-[14px]">
                      <span className="w-12 shrink-0 font-medium text-navy-700 tabular-nums">{e.time ?? 'dia'}</span>
                      <MaybeLink url={e.url} className="min-w-0 flex-1 truncate text-navy-950">{e.title}</MaybeLink>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </div>

          <div className="space-y-6">
            <Card
              title="Pergunte"
            >
              <form onSubmit={onSubmit} className="flex items-center gap-2 rounded-2xl border border-line bg-paper p-1.5 pl-3.5 focus-within:border-blue-400 focus-within:ring-4 focus-within:ring-blue-100">
                <label htmlFor="pergunta" className="sr-only">Sua pergunta</label>
                <input id="pergunta" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ex.: tem prova de química?" className="min-w-0 flex-1 bg-transparent text-[14.5px] outline-none placeholder:text-mute/70" />
                <button type="submit" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-navy-900 text-white transition hover:bg-blue-600 active:scale-95" aria-label="Perguntar">
                  <ArrowUp className="h-[18px] w-[18px]" />
                </button>
              </form>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {QUICK.map((s) => (
                  <button key={s} onClick={() => submit(s)} className="min-h-9 rounded-lg border border-line bg-white px-3 text-[13px] text-navy-800 transition-colors hover:border-blue-300">
                    {s}
                  </button>
                ))}
              </div>
              {answer && (
                <div className="mt-4 rounded-2xl bg-blue-50/70 p-4" aria-live="polite">
                  <p className="text-[12px] font-medium text-mute">“{answer.q}”</p>
                  <p className="mt-1.5 text-[14.5px] leading-relaxed text-navy-950">{answer.text}</p>
                  {answer.items.length > 0 && (
                    <ul className="mt-3 space-y-2">
                      {answer.items.map((it, i) => (
                        <li key={i} className="flex items-start justify-between gap-3 rounded-xl bg-white p-2.5">
                          <div className="min-w-0">
                            <MaybeLink url={it.url} className={cn('block text-[13.5px] font-medium', it.alert ? 'text-flame-600' : 'text-navy-950')}>{it.title}</MaybeLink>
                            <p className="mt-0.5 text-[12px] text-mute">{it.meta}</p>
                          </div>
                          <SourceChip source={it.source} />
                        </li>
                      ))}
                    </ul>
                  )}
                  {answer.link && (
                    <div className="mt-1">
                      <TextLink to={answer.link.to}>{answer.link.label}</TextLink>
                    </div>
                  )}
                </div>
              )}
            </Card>

            <Card title="Avisos recentes" action={<TextLink to="/avisos">Ver todos</TextLink>}>
              {notices.length === 0 ? (
                <p className="text-sm text-mute">Nenhum aviso por enquanto.</p>
              ) : (
                <ul className="space-y-3">
                  {notices.map((n) => (
                    <li key={n.id} className="border-l-2 pl-3" style={{ borderColor: n.important ? '#f26b1d' : '#dfe6f2' }}>
                      <MaybeLink url={n.url} className="line-clamp-2 text-[14px] font-medium text-navy-950">{n.title}</MaybeLink>
                      <p className="mt-0.5 flex items-center gap-2 text-[12px] text-mute">
                        {n.date ? shortDate(n.date) : ''} <SourceChip source={n.source} />
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </div>
      )}
    </div>
  )
}
