import { ChevronLeft, ChevronRight, Pause, Play, Share2, X } from 'lucide-react'
import { animate, motion, useReducedMotion } from 'motion/react'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { BrandMark, LogoMark } from '@/components/brand'
import { todayIso } from '@/lib/dates'
import { bars, passImage } from '@/lib/passImage'
import { fmt1 } from '@/lib/stats'
import { useStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { wrappedCards, type WrappedCard } from '@/lib/wrapped'

/**
 * "Diário de bordo": the year told as a flight, in the brand's world (the plane logo, the intro's night sky and
 * orange lines). Every card is one object from aviation: altimeter, take-off, departures board, passport, window,
 * pilot wings, boarding pass. Prototype, demo only.
 */
const STEP_MS = 7500
const ease = [0.22, 0.7, 0.2, 1] as const

type Scene = { bg: string; light?: boolean }
const SCENE: Record<WrappedCard['kind'], Scene> = {
  intro: { bg: 'bg-navy-950' },
  average: { bg: 'bg-paper', light: true },
  climb: { bg: 'bg-blue-500' },
  top: { bg: 'bg-ink' },
  exams: { bg: 'bg-blue-100', light: true },
  presence: { bg: 'bg-flame-500' },
  delivered: { bg: 'bg-navy-800' },
  style: { bg: 'bg-navy-900' },
  summary: { bg: 'bg-navy-950' },
}

/** Counts up to `to`; with reduced motion the number is simply there. */
function useCount(to: number, delay = 0.3, duration = 1.6) {
  const still = useReducedMotion()
  const [v, setV] = useState(still ? to : 0)
  useEffect(() => {
    if (still) return
    const c = animate(0, to, { duration, delay, ease, onUpdate: setV })
    return () => c.stop()
  }, [to, still, delay, duration])
  return still ? to : v
}

// fixed star field (no randomness on render: the same sky every time)
const STARS = Array.from({ length: 46 }, (_, i) => ({ x: (i * 73) % 100, y: (i * 41 + (i % 7) * 13) % 100, r: i % 5 === 0 ? 1.6 : 0.9 }))
const Stars = () => (
  <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden>
    {STARS.map((s, i) => (
      <circle key={i} cx={`${s.x}%`} cy={`${s.y}%`} r={s.r} fill="#fff" opacity={0.25 + (i % 4) * 0.15} />
    ))}
  </svg>
)

/** The school's orange curve, drawn across the scene. */
const Contrail = ({ d, delay = 0 }: { d: string; delay?: number }) => {
  const still = useReducedMotion()
  return (
    <svg viewBox="0 0 400 800" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden>
      <motion.path d={d} fill="none" stroke="#f26b1d" strokeWidth="3" strokeLinecap="round" initial={{ pathLength: still ? 1 : 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.4, delay, ease }} />
    </svg>
  )
}

const Cloud = ({ className, slow }: { className: string; slow?: boolean }) => {
  const still = useReducedMotion()
  return (
    <motion.div
      aria-hidden
      className={cn('pointer-events-none absolute h-10 rounded-full bg-white/80 blur-[1px] before:absolute before:-top-5 before:left-1/4 before:h-12 before:w-1/2 before:rounded-full before:bg-white/80', className)}
      animate={still ? undefined : { x: [0, slow ? -30 : -60, 0] }}
      transition={{ duration: slow ? 18 : 11, repeat: Infinity, ease: 'easeInOut' }}
    />
  )
}

// ---------------------------------------------------------------- scenes

function Intro() {
  const still = useReducedMotion()
  const year = todayIso().slice(0, 4)
  return (
    <>
      <Stars />
      <Contrail d="M-20 400 C 110 360, 250 300, 420 140" delay={0.3} />
      <motion.div
        className="relative mx-auto text-blue-300"
        initial={still ? false : { scale: 0.15, y: -120, opacity: 0 }}
        animate={{ scale: 1, y: 0, opacity: 1 }}
        transition={{ duration: 1.6, ease }}
      >
        <LogoMark size={150} />
      </motion.div>
      <div className="relative">
        <p className="font-display text-[15px] font-semibold text-flame-400">Diário de bordo {year}</p>
        <h1 className="mt-2 font-display text-[44px] leading-[1.02] font-bold tracking-tight">Seu ano letivo, do embarque ao pouso.</h1>
        <p className="mt-4 text-[17px] text-blue-100/80">Cada número aqui foi calculado no seu aparelho.</p>
      </div>
    </>
  )
}

/** Altimeter: the needle climbs to the year's average; the orange mark is the goal. */
function Average({ value, goal }: { value: number; goal: number }) {
  const v = useCount(value)
  const angle = (x: number) => -135 + x * 27
  return (
    <>
      <p className="font-display text-[15px] font-semibold text-flame-600">Altitude de cruzeiro</p>
      <div className="relative mx-auto w-full max-w-[300px]">
        <svg viewBox="0 0 240 240" className="w-full" role="img" aria-label={`Média do ano: ${fmt1(value)} de 10`}>
          <circle cx="120" cy="120" r="112" fill="#071a44" />
          <circle cx="120" cy="120" r="104" fill="none" stroke="#12398a" strokeWidth="1" />
          {Array.from({ length: 51 }, (_, i) => (
            <line key={i} x1="120" y1={i % 5 ? 22 : 18} x2="120" y2="30" stroke="#dbe7ff" strokeWidth={i % 5 ? 1 : 2.4} opacity={i % 5 ? 0.45 : 1} transform={`rotate(${angle(i / 5)} 120 120)`} />
          ))}
          {Array.from({ length: 11 }, (_, i) => {
            const a = ((angle(i) - 90) * Math.PI) / 180
            return (
              <text key={i} x={120 + Math.cos(a) * 74} y={124 + Math.sin(a) * 74} textAnchor="middle" fontSize="13" fontWeight="600" fill="#dbe7ff" fontFamily="Schibsted Grotesk">
                {i}
              </text>
            )
          })}
          <path d="M120 14 l-6 -8 h12z" fill="#f26b1d" transform={`rotate(${angle(goal)} 120 120)`} />
          <g transform={`rotate(${angle(v)} 120 120)`}>
            <path d="M117 128 L120 34 L123 128 Z" fill="#ff8a3d" />
            <path d="M118 128 L120 160 L122 128 Z" fill="#dbe7ff" />
          </g>
          <circle cx="120" cy="120" r="9" fill="#04102b" stroke="#ff8a3d" strokeWidth="3" />
          <text x="120" y="190" textAnchor="middle" fontSize="11" fill="#8fb4ff" fontFamily="Public Sans">
            média do ano
          </text>
        </svg>
      </div>
      <div>
        <p className="font-display text-[88px] leading-none font-bold tracking-tighter text-navy-950">{fmt1(v)}</p>
        <p className="mt-3 text-[17px] text-navy-800">
          {value >= goal ? `Acima da meta de ${goal}, com ${fmt1(value - goal)} de folga.` : `A meta é ${goal}. O boletim mostra onde dá para ganhar altura.`}
        </p>
      </div>
    </>
  )
}

/** Take-off: the flight path rises from the 1st to the 2nd semester. */
function Climb({ subject, from, to }: { subject: string; from: number; to: number }) {
  const still = useReducedMotion()
  const delta = useCount(to - from, 1.2, 1)
  return (
    <>
      <Cloud className="top-[30%] -right-8 w-28" slow />
      <Cloud className="top-[9%] -left-10 w-32" />
      <div>
        <p className="font-display text-[15px] font-semibold text-flame-100">Decolagem do ano</p>
        <h2 className="mt-2 font-display text-[52px] leading-none font-bold tracking-tight">{subject}</h2>
      </div>
      <svg viewBox="0 0 320 200" className="w-full overflow-visible" role="img" aria-label={`De ${fmt1(from)} no 1º semestre para ${fmt1(to)} no 2º`}>
        <line x1="0" y1="176" x2="320" y2="176" stroke="#dbe7ff" strokeWidth="3" strokeDasharray="14 10" opacity=".6" />
        <motion.path
          d="M24 170 C 120 168, 190 120, 286 40"
          fill="none"
          stroke="#fff"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray="2 10"
          initial={{ pathLength: still ? 1 : 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 1.6, delay: 0.3, ease }}
        />
        <circle cx="24" cy="170" r="7" fill="#fff" />
        <text x="24" y="150" textAnchor="middle" fill="#fff" fontSize="20" fontWeight="700" fontFamily="Schibsted Grotesk">{fmt1(from)}</text>
        <text x="24" y="198" textAnchor="middle" fill="#dbe7ff" fontSize="11" fontFamily="Public Sans">1º sem</text>
        <motion.g initial={still ? false : { opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 1.7, type: 'spring', bounce: 0.5 }} style={{ transformOrigin: '286px 40px' }}>
          <circle cx="286" cy="40" r="22" fill="#f26b1d" />
          <g transform="translate(272 26) scale(.875)" color="#fff">
            <LogoMark size={32} />
          </g>
          <text x="286" y="88" textAnchor="middle" fill="#fff" fontSize="20" fontWeight="700" fontFamily="Schibsted Grotesk">{fmt1(to)}</text>
          <text x="286" y="104" textAnchor="middle" fill="#dbe7ff" fontSize="11" fontFamily="Public Sans">2º sem</text>
        </motion.g>
      </svg>
      <p className="text-[17px] text-white/90">
        A matéria que mais subiu: <strong className="font-display text-2xl">+{fmt1(delta)}</strong> do 1º para o 2º semestre.
      </p>
    </>
  )
}

const FLAP = 'ABCDEFGHIJLMNOPQRSTUVXZ0123456789'
/** One split-flap line: letters spin through the alphabet, then settle left to right. */
function FlapRow({ text, start }: { text: string; start: number }) {
  const still = useReducedMotion()
  const [shown, setShown] = useState(still ? text : text.replace(/\S/g, ' '))
  useEffect(() => {
    if (still) return
    const t0 = performance.now() + start * 1000
    const id = setInterval(() => {
      const t = performance.now() - t0
      if (t < 0) return
      setShown([...text].map((ch, i) => (ch === ' ' || t > 260 + i * 70 ? ch : FLAP[Math.floor(Math.random() * FLAP.length)])).join(''))
      if (t > 300 + text.length * 70) clearInterval(id)
    }, 55)
    return () => clearInterval(id)
  }, [text, start, still])
  return (
    <span className="flex gap-[2px]" aria-hidden>
      {[...(still ? text : shown)].map((ch, i) => (
        <span key={i} className="relative grid h-8 w-[18px] place-items-center rounded-[3px] bg-[#16213a] font-display text-[17px] font-bold text-[#ffd8b8] shadow-[inset_0_-1px_0_#000] after:absolute after:inset-x-0 after:top-1/2 after:h-px after:bg-black/60">
          {ch}
        </span>
      ))}
    </span>
  )
}

/** Departures board: the strongest subjects, flap by flap. */
function Top({ subjects }: { subjects: { name: string; avg: number }[] }) {
  const pad = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().slice(0, 10).padEnd(10, ' ')
  return (
    <>
      <div className="flex items-end justify-between">
        <h2 className="font-display text-[40px] leading-none font-bold tracking-tight">Partidas</h2>
        <p className="text-right text-[13px] text-white/60">Suas matérias<br />mais fortes</p>
      </div>
      <div className="rounded-xl border border-white/10 bg-[#0b1426] p-3 shadow-[0_30px_60px_-20px_#000]">
        <div className="mb-2 flex justify-between px-1 text-[12px] text-white/50">
          <span>Destino</span>
          <span>Média</span>
        </div>
        <ol className="space-y-2" aria-label="Matérias mais fortes">
          {subjects.map((s, i) => (
            <li key={s.name} className="flex items-center justify-between gap-2">
              <span className="sr-only">{`${i + 1}º: ${s.name}, média ${fmt1(s.avg)}`}</span>
              <FlapRow text={pad(s.name)} start={0.3 + i * 0.5} />
              <FlapRow text={fmt1(s.avg)} start={0.6 + i * 0.5} />
            </li>
          ))}
        </ol>
      </div>
      <p className="text-[17px] text-white/80">{subjects.length > 1 ? `${subjects[0].name} lidera o painel.` : `${subjects[0].name} ficou acima da meta.`}</p>
    </>
  )
}

const INK = ['#d9560f', '#0b2a63', '#1d4ed8']
/** Passport page: one stamp per test taken. */
function Exams({ count, best, bestSubject, stamps }: { count: number; best: number; bestSubject: string; stamps: { subject: string; code: string }[] }) {
  const still = useReducedMotion()
  const n = useCount(count, 0.2, 0.2 + Math.min(stamps.length, 12) * 0.16)
  return (
    <>
      <div className="pointer-events-none absolute inset-0 opacity-50 [background:repeating-radial-gradient(circle_at_80%_20%,transparent_0_14px,rgba(29,78,216,.12)_14px_15px)]" aria-hidden />
      <div className="relative">
        <p className="font-display text-[15px] font-semibold text-blue-600">Passaporte escolar</p>
        <p className="mt-1 font-display text-[96px] leading-none font-bold tracking-tighter text-navy-950 tabular-nums">{Math.round(n)}</p>
        <p className="font-display text-2xl font-semibold text-navy-900">provas carimbadas</p>
      </div>
      <div className="relative grid grid-cols-3 gap-3" aria-hidden>
        {stamps.slice(0, 12).map((s, i) => {
          const round = i % 3 !== 1
          return (
            <motion.div
              key={i}
              className={cn('grid aspect-square place-items-center border-[3px] p-1 text-center leading-tight', round ? 'rounded-full' : 'rounded-lg border-double border-[5px]')}
              style={{ color: INK[i % 3], borderColor: INK[i % 3], rotate: ((i * 37) % 26) - 13 }}
              initial={still ? false : { scale: 2.4, opacity: 0 }}
              animate={{ scale: 1, opacity: 0.85 }}
              transition={{ delay: 0.25 + i * 0.16, type: 'spring', stiffness: 520, damping: 22 }}
            >
              <span>
                <span className="block font-display text-[13px] font-bold">{s.subject}</span>
                <span className="block text-[11px] font-semibold">{s.code.replace(/^P(\d+)_(\d)$/, 'Prova $1, $2º sem')}</span>
              </span>
            </motion.div>
          )
        })}
      </div>
      <p className="relative text-[17px] text-navy-800">
        Carimbo mais bonito: {fmt1(best)} em {bestSubject}.
      </p>
    </>
  )
}

/** Window seat: attendance inside the plane window, clouds passing outside. */
function Presence({ value }: { value: number }) {
  const v = useCount(value)
  return (
    <>
      <p className="font-display text-[15px] font-semibold text-navy-950">Lugar na janela</p>
      <div className="relative mx-auto aspect-[3/4] w-[min(72vw,270px)] rounded-[46%] bg-[#f4f7fc] p-[14px] shadow-[0_24px_50px_-18px_rgba(4,16,43,.6),inset_0_-6px_0_#dfe6f2]">
        <div className="relative h-full w-full overflow-hidden rounded-[46%] bg-gradient-to-b from-[#4f86f7] via-[#8fb4ff] to-[#ffe6d5] shadow-[inset_0_6px_14px_rgba(4,16,43,.35)]">
          <Cloud className="top-[22%] left-[40%] w-24" />
          <Cloud className="top-[66%] left-[-10%] w-32" slow />
          <div className="absolute inset-0 grid place-items-center">
            <p className="font-display text-[76px] leading-none font-bold tracking-tighter text-white tabular-nums drop-shadow-[0_2px_10px_rgba(4,16,43,.35)]">{Math.round(v)}%</p>
          </div>
        </div>
      </div>
      <p className="text-[20px] leading-snug font-medium text-navy-950">Você esteve em {Math.round(value)}% das aulas do ano.{value >= 90 ? ' Quase nunca perdeu o voo.' : ''}</p>
    </>
  )
}

/** Pilot wings, pinned on: the student's style, by a fixed rule. */
function Style({ title, why }: { title: string; why: string }) {
  const still = useReducedMotion()
  const feathers = [0, 1, 2, 3]
  return (
    <>
      <Stars />
      <p className="relative font-display text-[15px] font-semibold text-flame-400">Seu brevê de piloto</p>
      <motion.div
        className="relative mx-auto"
        initial={still ? false : { rotateY: 90, scale: 0.6 }}
        animate={{ rotateY: 0, scale: 1 }}
        transition={{ duration: 1, ease, delay: 0.2 }}
        aria-hidden
      >
        <svg viewBox="0 0 300 120" className="w-[min(82vw,320px)]">
          <defs>
            <linearGradient id="wing" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="#ffd8b8" />
              <stop offset="1" stopColor="#f26b1d" />
            </linearGradient>
          </defs>
          {[1, -1].map((side) => (
            <g key={side} transform={side === -1 ? 'translate(300 0) scale(-1 1)' : undefined}>
              {feathers.map((f) => (
                <rect key={f} x={18 + f * 16} y={34 + f * 15} width={110 - f * 16} height="11" rx="5.5" fill="url(#wing)" transform={`skewY(${-8 + f * 2})`} />
              ))}
            </g>
          ))}
          <circle cx="150" cy="60" r="38" fill="#04102b" stroke="url(#wing)" strokeWidth="5" />
          <g transform="translate(126 36) scale(1.5)" color="#8fb4ff">
            <LogoMark size={32} />
          </g>
        </svg>
      </motion.div>
      <div className="relative">
        <h2 className="font-display text-[54px] leading-[1] font-bold tracking-tight">{title}</h2>
        <p className="mt-3 text-[18px] text-blue-100/85">{why}</p>
      </div>
    </>
  )
}

function Delivered({ count }: { count: number }) {
  const n = useCount(count)
  return (
    <>
      <Stars />
      <p className="relative font-display text-[15px] font-semibold text-flame-400">Bagagem despachada</p>
      <p className="relative font-display text-[110px] leading-none font-bold tracking-tighter tabular-nums">{Math.round(n)}</p>
      <p className="relative text-[18px] text-white/85">lições entregues no Classroom.</p>
    </>
  )
}

/** Boarding pass: the shareable summary. Grades stay off until the student turns them on. */
function Summary({ all, showGrades, setShowGrades }: { all: WrappedCard[]; showGrades: boolean; setShowGrades: (v: boolean) => void }) {
  const still = useReducedMotion()
  const [done, setDone] = useState('')
  const year = todayIso().slice(0, 4)
  const fields: [string, string][] = []
  for (const c of all) {
    if (c.kind === 'average' && showGrades) fields.push(['Altitude (média)', fmt1(c.value)])
    if (c.kind === 'top') fields.push(['Destaque', c.subjects[0].name + (showGrades ? ` ${fmt1(c.subjects[0].avg)}` : '')])
    if (c.kind === 'climb') fields.push(['Decolou', c.subject + (showGrades ? ` +${fmt1(c.to - c.from)}` : '')])
    if (c.kind === 'exams') fields.push(['Carimbos', `${c.count} provas`])
    if (c.kind === 'presence') fields.push(['Presença', `${Math.round(c.value)}%`])
  }
  const style = all.find((c) => c.kind === 'style')
  const badge = style?.kind === 'style' ? style.title : 'Piloto'
  const card = useRef<HTMLElement>(null)
  // Drawn ahead of the tap: iOS only opens the share sheet if share() runs right after the tap.
  const key = fields.join() + badge
  const [drawn, setDrawn] = useState<{ key: string; file: File } | null>(null)
  // a picture drawn before the student changed the grades toggle is never shared
  const image = drawn?.key === key ? drawn.file : null
  useEffect(() => {
    let live = true
    passImage({ year, fields, badge, logo: card.current?.querySelector('header svg') }).then(
      (b) => live && setDrawn({ key, file: new File([b], `lernpilot-${year}.png`, { type: 'image/png' }) }),
      () => live && setDrawn(null),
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
      <Stars />
      <motion.article
        ref={card}
        className="relative z-20 overflow-hidden rounded-[18px] bg-white text-navy-950 shadow-[0_30px_70px_-25px_#000]"
        initial={still ? false : { y: 60, rotate: -4, opacity: 0 }}
        animate={{ y: 0, rotate: 0, opacity: 1 }}
        transition={{ duration: 0.9, ease }}
        aria-label="Cartão de embarque do seu ano"
      >
        <header className="flex items-center justify-between bg-navy-900 px-4 py-3 text-white">
          <span className="flex items-center gap-2 font-display text-[15px] font-semibold">
            <BrandMark className="h-6 w-6" /> Lernpilot
          </span>
          <span className="text-[13px] text-blue-300">Cartão de embarque {year}</span>
        </header>
        <div className="flex items-center justify-between px-5 pt-4">
          <div>
            <p className="font-display text-[40px] leading-none font-bold">FEV</p>
            <p className="text-[12px] text-mute">1º dia de aula</p>
          </div>
          <svg viewBox="0 0 90 20" className="w-20 text-flame-500" aria-hidden>
            <path d="M2 10 H70" stroke="currentColor" strokeWidth="2" strokeDasharray="4 4" />
            <path d="M72 3 L88 10 L72 17 L76 10 Z" fill="currentColor" />
          </svg>
          <div className="text-right">
            <p className="font-display text-[40px] leading-none font-bold">DEZ</p>
            <p className="text-[12px] text-mute">Férias</p>
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 px-5 py-4">
          <div>
            <dt className="text-[12px] text-mute">Passageiro</dt>
            <dd className="font-display text-[17px] font-semibold">Você</dd>
          </div>
          {fields.map(([k, v]) => (
            <div key={k}>
              <dt className="text-[12px] text-mute">{k}</dt>
              <dd className="font-display text-[17px] font-semibold">{v}</dd>
            </div>
          ))}
        </dl>
        <div className="relative border-t-2 border-dashed border-line">
          <span className="absolute -top-3 -left-3 h-6 w-6 rounded-full bg-navy-950" />
          <span className="absolute -top-3 -right-3 h-6 w-6 rounded-full bg-navy-950" />
        </div>
        <div className="flex items-center justify-between gap-4 px-5 py-4">
          <div>
            <p className="text-[12px] text-mute">Brevê</p>
            <p className="font-display text-[20px] font-bold text-flame-600">{badge}</p>
          </div>
          <svg viewBox="0 0 120 40" className="h-10 w-28" aria-hidden>
            {bars(fields.join()).reduce<{ x: number; el: ReactNode[] }>(
              (acc, w, i) => ({ x: acc.x + w + 1.5, el: [...acc.el, <rect key={i} x={acc.x} y="0" width={w} height="40" fill={i % 2 ? '#fff' : '#04102b'} />] }),
              { x: 0, el: [] },
            ).el}
          </svg>
        </div>
      </motion.article>
      <div className="relative z-20 space-y-3">
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-white">
          <input type="checkbox" checked={showGrades} onChange={(e) => setShowGrades(e.target.checked)} className="h-5 w-5 accent-flame-500" />
          Mostrar minhas notas no cartão
        </label>
        <button type="button" onClick={share} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-flame-500 px-5 font-semibold text-white hover:bg-flame-600">
          <Share2 className="h-5 w-5" aria-hidden /> {done || 'Compartilhar'}
        </button>
        <p className="text-sm text-white/65">Sem seu nome e sem a escola. Nada sai do aparelho até você compartilhar.</p>
      </div>
    </>
  )
}

function Body({ card, all, goal, showGrades, setShowGrades }: { card: WrappedCard; all: WrappedCard[]; goal: number; showGrades: boolean; setShowGrades: (v: boolean) => void }) {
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
      return <Summary all={all} showGrades={showGrades} setShowGrades={setShowGrades} />
  }
}

/** Progress as a flight route: a dot per card, the plane on the current one. */
function Route({ i, total, light, hot }: { i: number; total: number; light?: boolean; hot?: boolean }) {
  const still = useReducedMotion()
  const pct = total > 1 ? (i / (total - 1)) * 100 : 0
  return (
    <div className={cn('relative mx-2 h-6', light ? 'text-navy-900' : 'text-white')} aria-hidden>
      <div className="absolute inset-x-0 top-1/2 border-t-2 border-dashed border-current opacity-30" />
      <motion.div className={cn('absolute inset-y-0 left-0 top-1/2 border-t-2', hot ? 'border-navy-950' : 'border-flame-500')} initial={false} animate={{ width: `${pct}%` }} transition={{ duration: still ? 0 : 0.6, ease }} />
      {Array.from({ length: total }, (_, n) => (
        <span key={n} className={cn('absolute top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full', n <= i ? (hot ? 'bg-navy-950' : 'bg-flame-500') : 'bg-current opacity-40')} style={{ left: `${(n / (total - 1)) * 100}%` }} />
      ))}
      <motion.span className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2" initial={false} animate={{ left: `${pct}%` }} transition={{ duration: still ? 0 : 0.6, ease }}>
        <span className={cn('grid h-6 w-6 place-items-center rounded-full text-white', hot ? 'bg-navy-950' : 'bg-flame-500')}>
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
    if (paused || still || i >= last) return
    const t = setTimeout(() => go(1), STEP_MS)
    return () => clearTimeout(t)
  }, [i, paused, still, last, go])

  if (!demo) return <Navigate to="/central" replace /> // prototype: demo only
  const card = cards[i]
  const scene = SCENE[card.kind]
  const tone = scene.light ? 'text-navy-950' : 'text-white'

  return (
    <main className={cn('fixed inset-0 flex justify-center overflow-hidden transition-colors duration-700 motion-reduce:transition-none', scene.bg, tone)}>
      <div className="relative flex w-full max-w-md flex-col px-5 pt-4 pb-6">
        <div className="relative z-30 flex items-center gap-1">
          <div className="flex-1">
            <Route i={i} total={cards.length} light={scene.light} hot={card.kind === 'presence'} />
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

        <section key={i} aria-roledescription="cartão" aria-label={`Cartão ${i + 1} de ${cards.length}`} className="relative flex flex-1 flex-col justify-center gap-6">
          <Body card={card} all={cards} goal={data.study.goal} showGrades={showGrades} setShowGrades={setShowGrades} />
        </section>

        {/* tap the left or right of the screen, like stories; the buttons are the keyboard and screen-reader way */}
        <button type="button" tabIndex={-1} aria-hidden onClick={() => go(-1)} className="absolute inset-y-20 left-0 z-10 w-1/3 cursor-w-resize" />
        <button type="button" tabIndex={-1} aria-hidden onClick={() => go(1)} className="absolute inset-y-20 right-0 z-10 w-2/3 cursor-e-resize" />
        <div className="relative z-20 flex justify-between">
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
