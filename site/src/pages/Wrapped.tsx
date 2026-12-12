import { ChevronLeft, ChevronRight, Pause, Play, Share2, X } from 'lucide-react'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { fmt1 } from '@/lib/stats'
import { useStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { wrappedCards, type WrappedCard } from '@/lib/wrapped'

const STEP_MS = 7000
const BG = ['from-navy-950 via-navy-900 to-blue-600', 'from-flame-600 via-flame-500 to-flame-400', 'from-navy-900 via-blue-600 to-blue-400', 'from-navy-950 via-navy-800 to-flame-500']

/** Lines that rise one after the other; with reduced motion they are simply there. */
const Rise = ({ i, className, children }: { i: number; className?: string; children: ReactNode }) => (
  <div className={cn('animate-rise motion-reduce:animate-none', className)} style={{ animationDelay: `${150 + i * 220}ms` }}>
    {children}
  </div>
)
const Big = ({ children }: { children: ReactNode }) => <p className="font-display text-[clamp(4.5rem,22vw,8rem)] leading-none font-semibold tracking-tight">{children}</p>
const Small = ({ children }: { children: ReactNode }) => <p className="text-lg text-white/80">{children}</p>

function Body({ card, all, showGrades, setShowGrades }: { card: WrappedCard; all: WrappedCard[]; showGrades: boolean; setShowGrades: (v: boolean) => void }) {
  switch (card.kind) {
    case 'intro':
      return (
        <>
          <Rise i={0}><Small>Lernpilot</Small></Rise>
          <Rise i={1}><p className="font-display text-5xl leading-tight font-semibold">Seu ano letivo, em poucas telas.</p></Rise>
          <Rise i={2}><Small>Tudo calculado aqui no seu aparelho.</Small></Rise>
        </>
      )
    case 'average':
      return (
        <>
          <Rise i={0}><Small>Somando todas as matérias, sua média do ano ficou em</Small></Rise>
          <Rise i={1}><Big>{fmt1(card.value)}</Big></Rise>
          <Rise i={2}><Small>{card.value >= 6 ? 'Acima da média para passar. Mandou bem.' : 'Ainda dá para subir, e o boletim mostra onde.'}</Small></Rise>
        </>
      )
    case 'climb':
      return (
        <>
          <Rise i={0}><Small>A matéria que mais subiu</Small></Rise>
          <Rise i={1}><p className="font-display text-5xl font-semibold">{card.subject}</p></Rise>
          <Rise i={2}>
            <p className="font-display text-4xl font-semibold">
              {fmt1(card.from)} <span className="text-white/60">→</span> {fmt1(card.to)}
            </p>
          </Rise>
          <Rise i={3}><Small>Do 1º para o 2º semestre: +{fmt1(card.to - card.from)}.</Small></Rise>
        </>
      )
    case 'top':
      return (
        <>
          <Rise i={0}><Small>Suas matérias mais fortes</Small></Rise>
          <ol className="space-y-4">
            {card.subjects.map((s, i) => (
              <Rise key={s.name} i={i + 1}>
                <li className="flex items-baseline gap-4">
                  <span className="font-display text-5xl font-semibold text-white/50">{i + 1}</span>
                  <span className="flex-1 font-display text-3xl font-semibold">{s.name}</span>
                  <span className="text-xl text-white/80">{fmt1(s.avg)}</span>
                </li>
              </Rise>
            ))}
          </ol>
        </>
      )
    case 'exams':
      return (
        <>
          <Rise i={0}><Small>Neste ano você encarou</Small></Rise>
          <Rise i={1}><Big>{card.count}</Big></Rise>
          <Rise i={2}><p className="font-display text-3xl font-semibold">provas</p></Rise>
          <Rise i={3}><Small>A melhor nota foi {fmt1(card.best)}, em {card.bestSubject}.</Small></Rise>
        </>
      )
    case 'presence':
      return (
        <>
          <Rise i={0}><Small>Você esteve em</Small></Rise>
          <Rise i={1}><Big>{Math.round(card.value)}%</Big></Rise>
          <Rise i={2}><Small>das aulas do ano.</Small></Rise>
        </>
      )
    case 'delivered':
      return (
        <>
          <Rise i={0}><Small>Lições entregues no Classroom</Small></Rise>
          <Rise i={1}><Big>{card.count}</Big></Rise>
        </>
      )
    case 'style':
      return (
        <>
          <Rise i={0}><Small>Seu estilo de estudante</Small></Rise>
          <Rise i={1}><p className="font-display text-6xl leading-tight font-semibold">{card.title}</p></Rise>
          <Rise i={2}><Small>{card.why}</Small></Rise>
        </>
      )
    case 'summary':
      return <Summary all={all} showGrades={showGrades} setShowGrades={setShowGrades} />
  }
}

/** The shareable card. Grades stay hidden until the student turns them on. */
function Summary({ all, showGrades, setShowGrades }: { all: WrappedCard[]; showGrades: boolean; setShowGrades: (v: boolean) => void }) {
  const [copied, setCopied] = useState(false)
  const lines: [string, string][] = []
  for (const c of all) {
    if (c.kind === 'top') lines.push(['Destaque', c.subjects[0].name + (showGrades ? ` (${fmt1(c.subjects[0].avg)})` : '')])
    if (c.kind === 'climb') lines.push(['Mais subiu', c.subject + (showGrades ? ` (+${fmt1(c.to - c.from)})` : '')])
    if (c.kind === 'exams') lines.push(['Provas', String(c.count)])
    if (c.kind === 'presence') lines.push(['Presença', `${Math.round(c.value)}%`])
    if (c.kind === 'style') lines.push(['Estilo', c.title])
    if (c.kind === 'average' && showGrades) lines.unshift(['Média do ano', fmt1(c.value)])
  }
  const share = async () => {
    const text = `Meu ano no Lernpilot\n${lines.map(([k, v]) => `${k}: ${v}`).join('\n')}`
    try {
      if (navigator.share) await navigator.share({ text })
      else {
        await navigator.clipboard.writeText(text)
        setCopied(true)
      }
    } catch {
      /* the student closed the share sheet */
    }
  }
  return (
    <>
      <Rise i={0}><p className="font-display text-4xl font-semibold">Seu ano em resumo</p></Rise>
      <Rise i={1}>
        <dl className="relative z-20 divide-y divide-white/20 rounded-2xl bg-white/10 p-5 backdrop-blur-sm">
          {lines.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 py-2.5">
              <dt className="text-white/70">{k}</dt>
              <dd className="text-right font-semibold">{v}</dd>
            </div>
          ))}
        </dl>
      </Rise>
      <Rise i={2} className="relative z-20 space-y-3">
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-white/90">
          <input type="checkbox" checked={showGrades} onChange={(e) => setShowGrades(e.target.checked)} className="h-5 w-5 accent-flame-500" />
          Mostrar minhas notas no resumo
        </label>
        <button type="button" onClick={share} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-white px-5 font-semibold text-navy-950 hover:bg-blue-50">
          <Share2 className="h-5 w-5" aria-hidden /> {copied ? 'Copiado' : 'Compartilhar'}
        </button>
        <p className="text-sm text-white/70">Sem seu nome e sem a escola. Nada sai do aparelho até você compartilhar.</p>
      </Rise>
    </>
  )
}

export default function Wrapped() {
  const { demo, data } = useStore()
  const navigate = useNavigate()
  const cards = wrappedCards(data)
  const [i, setI] = useState(0)
  const [paused, setPaused] = useState(() => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [showGrades, setShowGrades] = useState(false)
  const last = cards.length - 1
  const go = useCallback((n: number) => setI((cur) => Math.max(0, Math.min(last, cur + n))), [last])

  useEffect(() => {
    document.title = 'Seu ano — Lernpilot'
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(1)
      else if (e.key === 'ArrowLeft') go(-1)
      else if (e.key === 'Escape') navigate('/central')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go, navigate])

  // stories advance on their own, except when paused, with reduced motion, or on the last card
  useEffect(() => {
    if (paused || i >= last) return
    const t = setTimeout(() => go(1), STEP_MS)
    return () => clearTimeout(t)
  }, [i, paused, last, go])

  if (!demo) return <Navigate to="/central" replace /> // prototype: demo only
  const card = cards[i]

  return (
    <main className={cn('fixed inset-0 flex justify-center bg-gradient-to-br text-white transition-colors duration-700 motion-reduce:transition-none', BG[i % BG.length])}>
      <div className="relative flex w-full max-w-md flex-col px-6 pt-4 pb-8">
        <div className="flex gap-1.5" aria-hidden>
          {cards.map((_, n) => (
            <span key={n} className="h-1 flex-1 overflow-hidden rounded-full bg-white/30">
              <span
                className={cn('block h-full origin-left rounded-full bg-white', n <= i ? 'w-full' : 'w-0')}
                style={n === i && !paused && i < last ? { animation: `sb-grow-x ${STEP_MS}ms linear forwards` } : undefined}
              />
            </span>
          ))}
        </div>
        <div className="relative z-20 mt-3 flex items-center justify-between">
          <p className="text-sm text-white/80" aria-live="polite">
            {i + 1} de {cards.length}
          </p>
          <div className="flex gap-1">
            <button type="button" onClick={() => setPaused((p) => !p)} aria-label={paused ? 'Continuar' : 'Pausar'} className="grid h-11 w-11 place-items-center rounded-xl hover:bg-white/10">
              {paused ? <Play className="h-5 w-5" /> : <Pause className="h-5 w-5" />}
            </button>
            <Link to="/central" aria-label="Fechar" className="grid h-11 w-11 place-items-center rounded-xl hover:bg-white/10">
              <X className="h-5 w-5" />
            </Link>
          </div>
        </div>

        <section key={i} aria-roledescription="cartão" aria-label={`Cartão ${i + 1} de ${cards.length}`} className="flex flex-1 flex-col justify-center gap-5">
          <Body card={card} all={cards} showGrades={showGrades} setShowGrades={setShowGrades} />
        </section>

        {/* tap the left or right of the screen, like stories; the buttons are the keyboard and screen-reader way */}
        <button type="button" tabIndex={-1} aria-hidden onClick={() => go(-1)} className="absolute inset-y-24 left-0 z-10 w-1/3 cursor-w-resize" />
        <button type="button" tabIndex={-1} aria-hidden onClick={() => go(1)} className="absolute inset-y-24 right-0 z-10 w-2/3 cursor-e-resize" />
        <div className="relative z-20 flex justify-between">
          <button type="button" onClick={() => go(-1)} disabled={i === 0} className="inline-flex min-h-11 items-center gap-1 rounded-xl px-3 hover:bg-white/10 disabled:opacity-30">
            <ChevronLeft className="h-5 w-5" aria-hidden /> Voltar
          </button>
          {i < last ? (
            <button type="button" onClick={() => go(1)} className="inline-flex min-h-11 items-center gap-1 rounded-xl px-3 hover:bg-white/10">
              Próximo <ChevronRight className="h-5 w-5" aria-hidden />
            </button>
          ) : (
            <Link to="/central" className="inline-flex min-h-11 items-center rounded-xl px-3 hover:bg-white/10">
              Fechar
            </Link>
          )}
        </div>
      </div>
    </main>
  )
}
