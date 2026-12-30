import { Check, ChevronLeft, ChevronRight, Pause, Play, Share2, X } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { BrandMark, LogoMark } from '@/components/brand'
import { Average, Climb, Delivered, Exams, Intro, NightLanding, Presence, Style, Top } from '@/components/WrappedScenes'
import { todayIso } from '@/lib/dates'
import { bars, passImage } from '@/lib/passImage'
import { fmt1 } from '@/lib/stats'
import { useStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { wrappedCards, type WrappedCard } from '@/lib/wrapped'

/**
 * "Diário de bordo": the year told as one flight, place by place (see components/WrappedScenes.tsx). This file is
 * the shell: progress, controls, and the boarding pass that can be shared. Prototype, demo only.
 */
const STEP_MS = 7500
const ease = [0.22, 0.7, 0.2, 1] as const

// text over the art: navy on the bright scenes; `foot` is the bottom of the screen, which can differ
const LIGHT: Partial<Record<WrappedCard['kind'], { foot?: boolean }>> = { exams: { foot: true }, average: {}, presence: {} }

/** What the student chose to put on the pass. Everything personal starts off. */
type Show = { grades: boolean; subjects: boolean; presence: boolean }
const CHOICES: [keyof Show, string][] = [['grades', 'Notas'], ['subjects', 'Matérias'], ['presence', 'Presença']]

/** Boarding pass: the shareable summary, on screen exactly as it is shared. */
function Summary({ all, show, setShow }: { all: WrappedCard[]; show: Show; setShow: (v: Show) => void }) {
  const still = useReducedMotion()
  const [saved, setSaved] = useState({ key: '', text: '' }) // what the button did, for the picture it did it to
  const year = todayIso().slice(0, 4)
  const fields: [string, string][] = []
  for (const c of all) {
    if (c.kind === 'average' && show.grades) fields.push(['Altitude (média)', fmt1(c.value)])
    if (c.kind === 'top' && show.subjects) fields.push(['Destaque', c.subjects[0].name + (show.grades ? ` ${fmt1(c.subjects[0].avg)}` : '')])
    if (c.kind === 'climb' && show.subjects) fields.push(['Decolou', c.subject + (show.grades ? ` +${fmt1(c.to - c.from)}` : '')])
    if (c.kind === 'exams') fields.push(['Carimbos', `${c.count} provas`])
    if (c.kind === 'presence' && show.presence) fields.push(['Presença', `${Math.round(c.value)}%`])
  }
  const style = all.find((c) => c.kind === 'style')
  const secret = style?.kind === 'style' && style.tellsPresence && !show.presence // the badge itself would tell the attendance
  const badge = style?.kind === 'style' && !secret ? style.title : 'Piloto do ano'
  // only the boxes that would change something
  const has: Record<keyof Show, boolean> = {
    grades: all.some((c) => c.kind === 'average'),
    subjects: all.some((c) => c.kind === 'top' || c.kind === 'climb'),
    presence: all.some((c) => c.kind === 'presence'),
  }
  // long values shrink instead of wrapping, like in the picture
  const fit = (text: string, max: number, room: number) => ({ fontSize: Math.min(max, room / text.length) })
  const code = bars(fields.join() || year)
  const card = useRef<HTMLElement>(null)
  // Drawn ahead of the tap: iOS only opens the share sheet if share() runs right after the tap.
  const key = fields.join() + badge
  const [drawn, setDrawn] = useState<{ key: string; file: File } | null>(null)
  // a picture drawn before the student changed the choices is never shared
  const image = drawn?.key === key ? drawn.file : null
  const [failedKey, setFailedKey] = useState('')
  const failed = failedKey === key
  const done = saved.key === key ? saved.text : ''
  const setDone = (text: string) => setSaved({ key, text })
  useEffect(() => {
    let live = true
    passImage({ year, fields, badge, logo: card.current?.querySelector('header svg'), plane: card.current?.querySelector('.pass-plane') }).then(
      (b) => live && setDrawn({ key, file: new File([b], `lernpilot-${year}.png`, { type: 'image/png' }) }),
      () => live && setFailedKey(key), // then the text is shared instead
    )
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fields is rebuilt each render; key holds its content
  }, [key, year])
  const share = async () => {
    const text = `Meu ano letivo ${year} no Lernpilot\n${fields.map(([k, v]) => `${k}: ${v}`).join('\n')}\nBrevê: ${badge}`
    try {
      if (image && navigator.canShare?.({ files: [image] })) await navigator.share({ files: [image], title: `Meu ano letivo ${year}` })
      else if (image) {
        // no file sharing here (most desktops): save the picture instead
        const a = document.createElement('a')
        a.href = URL.createObjectURL(image)
        a.download = image.name
        a.click()
        setTimeout(() => URL.revokeObjectURL(a.href), 1000)
        setDone('Imagem salva')
      } else if (navigator.share) await navigator.share({ text })
      else {
        await navigator.clipboard.writeText(text)
        setDone('Copiado')
      }
    } catch {
      /* the student closed the share sheet */
    }
  }
  return (
    <>
      <NightLanding />
      <div className="absolute inset-x-5 top-[64px] bottom-[68px] z-20 flex flex-col gap-4 [@media(max-height:740px)]:gap-1">
        {/* the pass grows in its own space, so the boxes and the button never move under the finger */}
        {/* on a very short screen only the pass scrolls: the choices and the privacy line stay in sight */}
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto [scrollbar-width:none] [@media(min-height:621px)]:overflow-visible">
        <motion.article
          ref={card}
          // the two half-moon cuts at the tear line are real holes, so the runway shows through
          className="my-auto shrink-0 text-navy-950 [--stub:88px] [@media(max-height:740px)]:[--stub:58px] [@media(max-height:620px)]:[--stub:48px] [mask-composite:intersect] [mask-image:radial-gradient(circle_12px_at_0_calc(100%-var(--stub)),transparent_97%,#000),radial-gradient(circle_12px_at_100%_calc(100%-var(--stub)),transparent_97%,#000)]"
          initial={still ? false : { y: 60, rotate: -4, opacity: 0 }}
          animate={{ y: 0, rotate: 0, opacity: 1 }}
          transition={{ duration: 0.9, ease }}
          aria-label="Cartão de embarque do seu ano"
        >
          <div className="rounded-t-2xl bg-flame-500 px-5 py-4 [@media(max-height:740px)]:py-2.5">
            <header className="flex items-center justify-between font-display text-[15px] font-bold">
              <span className="flex items-center gap-2">
                <BrandMark className="h-6 w-6" /> Lernpilot
              </span>
              <span>Embarque {year}</span>
            </header>
            <div className="mt-4 flex items-center justify-between [@media(max-height:740px)]:mt-2.5">
              <p className="font-display text-[min(7.1cqh,15cqw)] leading-[0.8] font-bold tracking-tighter">FEV</p>
              <span className="mx-2 flex flex-1 items-center" aria-hidden>
                <span className="flex-1 border-t-[3px] border-dotted border-navy-950" />
                <LogoMark size={38} className="pass-plane mx-1" />
                <span className="flex-1 border-t-[3px] border-dotted border-navy-950" />
              </span>
              <p className="font-display text-[min(7.1cqh,15cqw)] leading-[0.8] font-bold tracking-tighter">DEZ</p>
            </div>
            <div className="mt-2.5 flex justify-between text-[14px] font-medium [@media(max-height:620px)]:hidden">
              <span>1º dia de aula</span>
              <span>Férias</span>
            </div>
          </div>
          <dl className="grid grid-cols-[2fr_3fr] gap-x-4 gap-y-2.5 bg-white px-5 py-4 [@media(max-height:740px)]:gap-y-1 [@media(max-height:740px)]:py-1.5 [@media(max-height:620px)]:gap-y-0">
            {([['Passageiro', 'Eu'], ...fields] as [string, string][]).map(([k, v]) => (
              <div key={k}>
                <dt className="text-[13px] text-mute [@media(max-height:740px)]:leading-4">{k}</dt>
                <dd className="font-display leading-6 font-bold whitespace-nowrap" style={fit(v, 19, 285)}>{v}</dd>
              </div>
            ))}
          </dl>
          <div className="relative flex h-(--stub) items-center justify-between gap-4 rounded-b-2xl bg-white px-5 before:absolute before:inset-x-4 before:top-0 before:border-t-2 before:border-dashed before:border-blue-300">
            <div>
              <p className="text-[13px] text-mute [@media(max-height:740px)]:leading-4">Brevê</p>
              <p className="font-display leading-6 font-bold whitespace-nowrap text-flame-600" style={fit(badge, 20, 255)}>{badge}</p>
            </div>
            <svg viewBox={`0 0 ${code.reduce((t, w) => t + w + 1.5, -1.5)} 44`} className="h-12 w-32 shrink-0 [@media(max-height:740px)]:h-9" preserveAspectRatio="none" aria-hidden>
              {code.reduce<{ x: number; el: ReactNode[] }>(
                (acc, w, i) => ({ x: acc.x + w + 1.5, el: i % 2 ? acc.el : [...acc.el, <rect key={i} x={acc.x} width={w} height="44" fill="#04102b" />] }),
                { x: 0, el: [] },
              ).el}
            </svg>
          </div>
        </motion.article>
        </div>
        <div className="relative isolate space-y-2 before:absolute before:-inset-x-5 before:-top-1 before:-z-10 before:-bottom-[68px] before:bg-navy-950 before:content-[''] [@media(min-height:741px)]:before:hidden [@media(max-height:740px)]:space-y-1">
          <fieldset className="flex flex-wrap items-center justify-between">
            <legend className="text-[16px] font-semibold">Incluir na imagem:</legend>
            {CHOICES.filter(([k]) => has[k]).map(([k, label]) => (
              <label key={k} className="flex min-h-11 cursor-pointer items-center gap-2">
                <span className="relative grid h-6 w-6 place-items-center">
                  <input type="checkbox" checked={show[k]} onChange={(e) => setShow({ ...show, [k]: e.target.checked })} className="h-6 w-6 cursor-pointer appearance-none rounded-[6px] border-2 border-blue-200 checked:border-flame-500 checked:bg-flame-500" />
                  {show[k] && <Check className="pointer-events-none absolute h-4 w-4 text-navy-950" strokeWidth={3.5} aria-hidden />}
                </span>
                {label}
              </label>
            ))}
          </fieldset>
          <button type="button" onClick={share} disabled={!image && !failed} className="disabled:opacity-70 flex min-h-13 w-full [@media(max-height:740px)]:min-h-11 items-center justify-center gap-2 rounded-xl bg-white px-5 font-display text-[18px] font-bold text-navy-950 hover:bg-blue-100">
            <Share2 className="h-5 w-5" aria-hidden /> {done || (image || failed ? 'Compartilhar imagem' : 'Preparando…')}
          </button>
          <p className="text-[14px] text-blue-100">Notas, matérias e presença{style?.kind === 'style' && style.tellsPresence && ' (com seu brevê de ouro)'} só vão se você marcar. Seu nome e sua escola nunca vão.</p>
        </div>
      </div>
    </>
  )
}

function Body({ card, all, goal, show, setShow }: { card: WrappedCard; all: WrappedCard[]; goal: number; show: Show; setShow: (v: Show) => void }) {
  switch (card.kind) {
    case 'intro':
      return <Intro />
    case 'average':
      return <Average value={card.value} goal={goal} />
    case 'climb':
      return <Climb {...card} />
    case 'top':
      return <Top subjects={card.subjects} />
    case 'exams':
      return <Exams {...card} />
    case 'presence':
      return <Presence value={card.value} />
    case 'delivered':
      return <Delivered count={card.count} />
    case 'style':
      return <Style title={card.title} why={card.why} />
    case 'summary':
      return <Summary all={all} show={show} setShow={setShow} />
  }
}

/** Progress as a flight route: a dot per card, the plane on the current one. */
function Route({ i, total, light }: { i: number; total: number; light: boolean }) {
  const still = useReducedMotion()
  const pct = total > 1 ? (i / (total - 1)) * 100 : 0
  return (
    <div className={cn('relative mx-2 h-6', light ? 'text-navy-900' : 'text-white')} aria-hidden>
      <div className="absolute inset-x-0 top-1/2 border-t-2 border-dashed border-current opacity-30" />
      <motion.div className="absolute top-1/2 left-0 border-t-2 border-flame-500" initial={false} animate={{ width: `${pct}%` }} transition={{ duration: still ? 0 : 0.6, ease }} />
      {Array.from({ length: total }, (_, n) => (
        <span key={n} className={cn('absolute top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full', n <= i ? 'bg-flame-500' : 'bg-current opacity-40')} style={{ left: `${(n / (total - 1)) * 100}%` }} />
      ))}
      <motion.span className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2" initial={false} animate={{ left: `${pct}%` }} transition={{ duration: still ? 0 : 0.6, ease }}>
        <span className="grid h-6 w-6 place-items-center rounded-full bg-flame-500 text-navy-950">
          <LogoMark size={16} />
        </span>
      </motion.span>
    </div>
  )
}

export default function Wrapped() {
  const { demo, data } = useStore()
  const navigate = useNavigate()
  const still = useReducedMotion()
  const cards = wrappedCards(data)
  const [i, setI] = useState(0)
  const [paused, setPaused] = useState(!!still)
  const [show, setShow] = useState<Show>({ grades: false, subjects: false, presence: false })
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
    if (paused || still || i >= last) return
    const t = setTimeout(() => go(1), STEP_MS)
    return () => clearTimeout(t)
  }, [i, paused, still, last, go])

  if (!demo) return <Navigate to="/central" replace /> // prototype: demo only
  const card = cards[i]
  const light = LIGHT[card.kind]

  return (
    <main className="fixed inset-0 flex justify-center bg-ink text-white">
      {/* a phone-shaped frame on large screens, like stories on the web */}
      <div className="relative flex w-full max-w-[480px] flex-col justify-between overflow-hidden [container-type:size] px-5 pt-4 pb-5">
        <div className={cn('relative z-30 flex items-center gap-1', light && 'text-navy-950')}>
          <div className="flex-1">
            <Route i={i} total={cards.length} light={!!light} />
          </div>
          <button type="button" onClick={() => setPaused((p) => !p)} aria-label={paused ? 'Continuar' : 'Pausar'} className="grid h-11 w-11 place-items-center rounded-xl hover:bg-current/10">
            {paused ? <Play className="h-5 w-5" /> : <Pause className="h-5 w-5" />}
          </button>
          <Link to="/central" aria-label="Fechar" className="grid h-11 w-11 place-items-center rounded-xl hover:bg-current/10">
            <X className="h-5 w-5" />
          </Link>
        </div>
        <p className="sr-only" aria-live="polite">
          Cartão {i + 1} de {cards.length}
        </p>

        <section key={i} aria-roledescription="cartão" aria-label={`Cartão ${i + 1} de ${cards.length}`} className="absolute inset-0">
          <Body card={card} all={cards} goal={data.study.goal} show={show} setShow={setShow} />
        </section>

        {/* tap the left or right of the screen, like stories; the buttons are the keyboard and screen-reader way */}
        <button type="button" tabIndex={-1} aria-hidden onClick={() => go(-1)} className="absolute inset-y-20 left-0 z-10 w-1/3 cursor-w-resize" />
        <button type="button" tabIndex={-1} aria-hidden onClick={() => go(1)} className="absolute inset-y-20 right-0 z-10 w-2/3 cursor-e-resize" />
        <div className={cn('relative z-20 flex justify-between', light?.foot && 'text-navy-950')}>
          <button type="button" onClick={() => go(-1)} disabled={i === 0} className="inline-flex min-h-11 items-center gap-1 rounded-xl px-3 font-medium hover:bg-current/10 disabled:opacity-30">
            <ChevronLeft className="h-5 w-5" aria-hidden /> Voltar
          </button>
          {i < last ? (
            <button type="button" onClick={() => go(1)} className="inline-flex min-h-11 items-center gap-1 rounded-xl px-3 font-medium hover:bg-current/10">
              Próximo <ChevronRight className="h-5 w-5" aria-hidden />
            </button>
          ) : (
            <Link to="/central" className="inline-flex min-h-11 items-center rounded-xl px-3 font-medium hover:bg-current/10">
              Pousar
            </Link>
          )}
        </div>
      </div>
    </main>
  )
}
