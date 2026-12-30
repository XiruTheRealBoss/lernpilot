import { animate, motion, useReducedMotion } from 'motion/react'
import { useEffect, useState, type ReactNode } from 'react'
import { LogoMark } from '@/components/brand'
import { LandingPlane } from '@/components/landing-plane'
import { todayIso } from '@/lib/dates'
import { fmt1 } from '@/lib/stats'
import { cn } from '@/lib/utils'

/**
 * The places of the Wrapped trip, in the order of a real flight: runway at dawn, terminal, passport control,
 * take-off, cockpit, window seat, baggage belt, uniform, night landing. Each one fills the screen: art on a
 * 390×844 stage with 70 units of bleed each side (short screens shrink the art and show the bleed), copy in HTML
 * sized by the frame's height (cqh, 1cqh = 8.44px at 844) so both shrink together.
 */
const ease = [0.22, 0.7, 0.2, 1] as const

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

const Stage = ({ children, label, align = 'xMidYMid' }: { children: ReactNode; label?: string; align?: 'xMidYMid' | 'xMidYMax' }) => (
  <svg viewBox="-70 0 530 844" preserveAspectRatio={`${align} slice`} className="absolute inset-0 h-full w-full" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
    {children}
  </svg>
)
const Head = ({ children, className }: { children: ReactNode; className?: string }) => <div className={cn('absolute inset-x-5 top-[max(68px,9.5cqh)] text-balance', className)}>{children}</div>
/** The floor of the scene starts right above the caption, so no drawing crosses the text on a short screen. */
const FLOOR = "isolate before:absolute before:-inset-x-5 before:-top-1 before:-z-10 before:bottom-[calc(-1*max(68px,9cqh))] before:bg-navy-950 before:content-['']"
const Foot = ({ children, className }: { children: ReactNode; className?: string }) => <div className={cn('absolute inset-x-5 bottom-[max(68px,9cqh)] text-[max(16px,2.1cqh)] leading-snug text-pretty', className)}>{children}</div>

/** An airliner from the side, nose to the right, in the school's colours with the logo on the fin. 240×66, wheels down to 73. */
const SidePlane = () => (
  <g>
    <defs>
      <linearGradient id="hull" x1="0" x2="0" y1="0" y2="1">
        <stop offset="0" stopColor="#fff" />
        <stop offset=".55" stopColor="#f1f5fc" />
        <stop offset="1" stopColor="#9fb2d3" />
      </linearGradient>
      <linearGradient id="nacelle" x1="0" x2="0" y1="0" y2="1">
        <stop offset="0" stopColor="#3b76f0" />
        <stop offset=".5" stopColor="#1d4ed8" />
        <stop offset="1" stopColor="#0b2a63" />
      </linearGradient>
      <linearGradient id="wing" x1="0" x2="0" y1="0" y2="1">
        <stop offset="0" stopColor="#c6d2e8" />
        <stop offset="1" stopColor="#8296bb" />
      </linearGradient>
      <clipPath id="hullcut"><path d={HULL} /></clipPath>
    </defs>
    {/* far side: tailplane */}
    <path d="M38 33 L22 27 H14 L22 34Z" fill="#8296bb" />
    <path d="M62 28 C52 27 47 24 43 18 L25 -13 H8 L16 33Z" fill="#1d4ed8" />
    <path d="M18 -13 H8 L16 33 L27 32Z" fill="#f26b1d" />
    <path d="M12 -13 H8 L16 33 L19 32.6Z" fill="#c94e0c" />
    <g transform="translate(25.5 6) scale(.74)" color="#fff"><LogoMark size={19} /></g>
    <path d={HULL} fill="url(#hull)" />
    <g clipPath="url(#hullcut)">
      <path d="M0 20 H62 C48 34 36 44 24 60 H0Z" fill="#1d4ed8" />
      <path d="M62 20 H69 C54 35 43 46 32 60 H24 C36 44 48 34 62 20Z" fill="#f26b1d" />
    </g>
    {Array.from({ length: 25 }, (_, i) => (
      <rect key={i} x={74 + i * 5} y="36" width="2.2" height="3.4" rx="1.1" fill="#12264f" />
    ))}
    {[64, 204].map((x) => <rect key={x} x={x} y="32.5" width="5.5" height="12" rx="1.5" fill="none" stroke="#7388b0" strokeWidth=".8" />)}
    <path d="M216 32.5 L223.5 34.3 L228 38 L215.5 37.5Z" fill="#071a44" />
    <path d="M219.7 33.4 L220.3 37.7" stroke="#dfe6f2" strokeWidth=".8" />
    <text x="168" y="33.5" fontSize="6.5" fontWeight="700" fill="#1d4ed8" className="font-display">Lernpilot</text>
    {/* near side: tailplane, engine, wing with its tip turned up */}
    <path d="M42 36 L18 43 H9 L20 36Z" fill="url(#wing)" />
    <path d="M118 48 H139 L134 55 H122Z" fill="#8296bb" />
    <path d="M112 58 L106 60 L112 62.5Z" fill="#5b6b88" />
    <path d="M112 55 C120 52 134 51.5 143 52.5 V66 C134 67.5 120 66.5 112 63.5Z" fill="url(#nacelle)" />
    <path d="M141 52.3 L145.5 53 V65.5 L141 66.3Z" fill="#eef3fb" />
    <ellipse cx="145.5" cy="59.25" rx="1.7" ry="6.2" fill="#04102b" />
    <path d="M142 46.5 C130 49 98 59 74 65.5 L63 66 C72 59 88 51 98 46.5Z" fill="url(#wing)" />
    <path d="M142 46.5 C130 49 98 59 74 65.5 L70 65.7 C94 58 122 49.5 134 46.5Z" fill="#eef3fb" />
    <path d="M74 65.5 L63 66 C58 63.5 55.5 60 53 55 H57 C60 60 66 63.5 74 65.5Z" fill="#f26b1d" />
  </g>
)
const HULL = 'M237 44 C236 39 229 33 219 30 C213 28 206 27 198 27 H70 C44 27 22 30 4 33 C1 34 1 37 5 38.5 C28 45 46 53 76 53 H206 C224 53 237 50 237 44Z'

/** Its landing gear, wheels on y = 73. */
const Gear = () => (
  <g>
    <path d="M96.5 50 V67 M203 50 V67" stroke="#5b6b88" strokeWidth="2.6" />
    {[92, 101, 200.5, 205.5].map((x, i) => <g key={x}><circle cx={x} cy={i < 2 ? 68.5 : 69.5} r={i < 2 ? 4.5 : 3.5} fill="#04102b" /><circle cx={x} cy={i < 2 ? 68.5 : 69.5} r="1.5" fill="#8fa3c8" /></g>)}
  </g>
)

const Cloud = ({ x, y, s = 1, fill = '#fff', drift = 24 }: { x: number; y: number; s?: number; fill?: string; drift?: number }) => {
  const still = useReducedMotion()
  return (
    <motion.g animate={still ? undefined : { x: [0, -drift, 0] }} transition={{ duration: 16, repeat: Infinity, ease: 'easeInOut' }}>
      <path transform={`translate(${x} ${y}) scale(${s})`} d="M14 46 A14 14 0 0 1 16 18 A22 22 0 0 1 56 10 A17 17 0 0 1 88 20 A13.500 13.500 0 0 1 90 46Z" fill={fill} />
    </motion.g>
  )
}

/** A runway in perspective, from the horizon to under your feet. */
const Runway = ({ y, night }: { y: number; night?: boolean }) => {
  const at = (t: number) => y + (844 - y) * t * t // perspective: marks spread out as they come closer
  const half = (yy: number) => 16 + ((yy - y) / (844 - y)) * 230
  return (
    <g>
      <path d={`M179 ${y} H211 L441 844 H-51Z`} fill={night ? '#0a1838' : '#13264f'} />
      {(night ? [] : [0.2, 0.34, 0.48, 0.62, 0.76, 0.9]).map((t) => {
        const a = at(t)
        const b = at(t + 0.07)
        const w = (yy: number) => half(yy) * 0.05
        return <path key={t} d={`M${195 - w(a)} ${a} H${195 + w(a)} L${195 + w(b)} ${b} H${195 - w(b)}Z`} fill="#fff" opacity=".85" />
      })}
      {(night ? [] : [0.17, 0.27, 0.38, 0.5, 0.63, 0.77]).flatMap((t) =>
        [-1, 1].map((side) => {
          const yy = at(t)
          return (
            <g key={`${t}${side}`}>
              <circle cx={195 + side * (half(yy) + 4 + t * 8)} cy={yy} r={3 + t * 12} fill="#ff8a3d" opacity=".22" />
              <circle cx={195 + side * (half(yy) + 4 + t * 8)} cy={yy} r={1.2 + t * 4} fill="#ffd8b8" />
            </g>
          )
        }),
      )}
    </g>
  )
}

const Tower = ({ x, y, fill }: { x: number; y: number; fill: string }) => (
  <g transform={`translate(${x} ${y})`} fill={fill}>
    <path d="M-7 0 L-5 -62 H5 L7 0Z" />
    <path d="M-19 -82 H19 L12 -60 H-12Z" />
    <rect x="-14" y="-88" width="28" height="5" rx="2" />
    <rect x="-1" y="-106" width="2" height="20" />
  </g>
)

// ---------------------------------------------------------------- the trip

/** Runway at dawn: the logo's plane, in 3D, comes in to land against the sun. */
export function Intro() {
  const still = useReducedMotion()
  return (
    <>
      <Stage align="xMidYMax">
        <defs>
          <linearGradient id="dawn" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#071a44" />
            <stop offset=".4" stopColor="#1d4ed8" />
            <stop offset=".78" stopColor="#ff8a3d" />
            <stop offset="1" stopColor="#ffd8b8" />
          </linearGradient>
        </defs>
        <rect x="-70" width="530" height="590" fill="url(#dawn)" />
        <motion.circle cx="195" r="118" fill="#ffe6d5" initial={still ? false : { cy: 690 }} animate={{ cy: 530 }} transition={{ duration: 2.2, ease }} />
        <rect x="-70" y="580" width="530" height="264" fill="#04102b" />
        <g fill="#04102b">
          <path d="M-70 590 V560 H-20 V556 H34 V546 H98 V562 H128 V590Z M262 590 V566 H300 V552 H356 V560 H410 V550 H460 V590Z" />
        </g>
        <Tower x={62} y={556} fill="#04102b" />
        <Runway y={580} />
      </Stage>
      <LandingPlane still={!!still} />
      <Head>
        <h1 className="font-display text-[10cqh] leading-[0.8] font-bold tracking-tighter">{todayIso().slice(0, 4)}</h1>
        <p className="mt-[2.4cqh] max-w-[17ch] font-display text-[3.2cqh] leading-[1.1] font-semibold">Seu ano letivo, do embarque ao pouso.</p>
      </Head>
    </>
  )
}

const FLAP = 'ABCDEFGHIJLMNOPQRSTUVXZ0123456789'
/** One split-flap line: letters spin through the alphabet, then settle left to right. */
function FlapRow({ text, start, hot }: { text: string; start: number; hot?: boolean }) {
  const still = useReducedMotion()
  const [shown, setShown] = useState(still ? text : text.replace(/\S/g, ' '))
  useEffect(() => {
    if (still || !text.trim()) return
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
        <span key={i} className={cn('relative grid h-[4cqh] w-[20px] place-items-center rounded-[3px] bg-gradient-to-b from-[#22304f] from-50% to-[#182440] to-50% font-display text-[20px] font-bold after:absolute after:inset-x-0 after:top-1/2 after:h-px after:bg-[#04102b]', hot ? 'text-flame-400' : 'text-white')}>
          {ch}
        </span>
      ))}
    </span>
  )
}

/** A subject in the board's 10 letters: known long names are shortened, the others end at a whole word. */
const BOARD: Record<string, string> = { 'EDUCACAO FISICA': 'ED. FISICA', 'LINGUA PORTUGUESA': 'PORTUGUES', 'LINGUA INGLESA': 'INGLES', 'LINGUA ALEMA': 'ALEMAO', 'LINGUA ESPANHOLA': 'ESPANHOL', 'ENSINO RELIGIOSO': 'RELIGIAO' }
function boardName(name: string) {
  const s = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim()
  if (BOARD[s]) return BOARD[s]
  const cut = s.slice(0, 11).lastIndexOf(' ')
  return s.length <= 10 ? s : cut > 3 ? s.slice(0, cut) : s.slice(0, 9) + '.'
}

/** Terminal: the departures board hangs from the ceiling; outside the glass, the plane waits. */
export function Top({ subjects }: { subjects: { name: string; avg: number }[] }) {
  const pad = (s: string) => boardName(s).padEnd(10, ' ')
  const rows = [...subjects, ...Array<null>(5 - subjects.length).fill(null)]
  return (
    <>
      <Stage align="xMidYMax">
        <rect x="-70" width="530" height="844" fill="#0b2a63" />
        {/* the glass wall and the apron */}
        <rect x="-70" y="330" width="530" height="360" fill="#8fb4ff" />
        <rect x="-70" y="470" width="530" height="140" fill="#ffd8b8" />
        <Cloud x={30} y={440} s={0.9} fill="#dbe7ff" />
        <Tower x={338} y={600} fill="#4f86f7" />
        <rect x="-70" y="598" width="530" height="92" fill="#5b7fbf" />
        <path d="M-70 640 H460" stroke="#ffe6d5" strokeWidth="4" strokeDasharray="26 16" />
        <ellipse cx="148" cy="630" rx="140" ry="6" fill="#071a44" opacity=".35" />
        <g transform="translate(3 540) scale(1.2)">
          <Gear />
          <SidePlane />
        </g>
        {[-63, 96, 255, 414].map((x) => (
          <rect key={x} x={x} y="330" width="7" height="360" fill="#071a44" />
        ))}
        <rect x="-70" y="686" width="530" height="158" fill="#04102b" />
        <rect x="-70" y="686" width="530" height="6" fill="#12398a" />
        {/* a student with a backpack and a wheeled case */}
        <g fill="#04102b" transform="translate(306 566)">
          <circle cx="24" cy="14" r="13" />
          <path d="M8 34 Q24 24 40 34 L42 84 L38 136 H27 L24 92 L21 136 H10 L6 84Z" />
          <rect x="-6" y="38" width="20" height="38" rx="8" fill="#f26b1d" />
          <path d="M40 76 L56 88" stroke="#04102b" strokeWidth="6" strokeLinecap="round" />
          <path d="M56 86 V100" stroke="#04102b" strokeWidth="3" />
          <rect x="46" y="98" width="24" height="34" rx="4" />
          <circle cx="51" cy="135" r="3" />
          <circle cx="65" cy="135" r="3" />
        </g>
      </Stage>
      <div className="absolute inset-x-3 top-[max(60px,7.6cqh)]">
        <div className="mx-14 flex h-[2.4cqh] justify-between" aria-hidden>
          <span className="w-1.5 bg-navy-950" />
          <span className="w-1.5 bg-navy-950" />
        </div>
        <div className="overflow-hidden rounded-lg bg-navy-950 shadow-[0_18px_0_-10px_rgba(4,16,43,.35)]">
          <div className="flex items-center justify-between bg-flame-500 px-4 py-[1.1cqh] text-navy-950">
            <h2 className="font-display text-[30px] leading-none font-bold tracking-tight">Partidas</h2>
            <LogoMark size={32} />
          </div>
          <ol className="space-y-[.7cqh] p-3" aria-label="Matérias com as maiores médias">
            {rows.map((s, i) => (
              <li key={i} className="flex justify-between" aria-hidden={!s || undefined}>
                {s && <span className="sr-only">{`${s.name}, média ${fmt1(s.avg)}`}</span>}
                <FlapRow text={s ? pad(s.name) : ' '.repeat(10)} start={0.3 + i * 0.5} />
                <FlapRow text={s ? fmt1(s.avg).padStart(4, ' ') : ' '.repeat(4)} start={0.6 + i * 0.5} hot />
              </li>
            ))}
          </ol>
        </div>
      </div>
      <Foot className={FLOOR}>{subjects.length > 1 ? `${subjects[0].name} sai na frente: sua maior média do ano.` : `${subjects[0].name} ficou acima da meta.`}</Foot>
    </>
  )
}

const INK = ['#c2410c', '#0b2a63', '#1d4ed8']
const SHAPES = [
  <g key="c"><circle r="54" /><circle r="47" strokeWidth="1.5" /></g>,
  <g key="r"><rect x="-58" y="-38" width="116" height="76" rx="6" /><rect x="-52" y="-32" width="104" height="64" rx="3" strokeWidth="1.5" /></g>,
  <path key="h" d="M-34 -48 H34 L60 0 L34 48 H-34 L-60 0Z" />,
  <g key="o"><ellipse rx="62" ry="42" /><ellipse rx="55" ry="35" strokeWidth="1.5" strokeDasharray="3 3" /></g>,
]
/** Passport control: one stamp per test taken, on a page with a security pattern and the machine-readable line. */
export function Exams({ count, best, bestSubject, stamps }: { count: number; best: number; bestSubject: string; stamps: { subject: string; code: string }[] }) {
  const still = useReducedMotion()
  const shown = stamps.slice(0, 12)
  const n = useCount(count, 0.2, 0.2 + shown.length * 0.16)
  const rows = Math.ceil(shown.length / 3)
  const gap = Math.min(150, 420 / rows)
  return (
    <>
      <Stage label={`${count} provas feitas no ano`}>
        <defs>
          {/* uneven ink: the stamp's edge breaks up like rubber on paper */}
          <filter id="ink" x="-10%" y="-10%" width="120%" height="120%">
            <feTurbulence type="fractalNoise" baseFrequency=".09" numOctaves="2" seed="4" result="n" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale="2.2" result="d" />
            <feColorMatrix in="n" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -5 4.5" result="m" />
            <feComposite in="d" in2="m" operator="in" />
          </filter>
        </defs>
        <rect x="-70" width="530" height="844" fill="#dbe7ff" />
        <g fill="none" stroke="#8fb4ff" strokeWidth="1" opacity=".55">
          {Array.from({ length: 34 }, (_, i) => (
            <path key={i} d={`M-90 ${i * 26} C 20 ${i * 26 - 46}, 110 ${i * 26 + 46}, 190 ${i * 26} S 370 ${i * 26 - 46}, 470 ${i * 26}`} />
          ))}
        </g>
        <g transform="translate(35 260)" color="#cbdbfb">
          <LogoMark size={320} />
        </g>
        {/* the fold between the two pages */}
        <rect x="-70" y="196" width="530" height="16" fill="#0b2a63" opacity=".08" />
        <rect x="-70" y="203" width="530" height="2" fill="#0b2a63" opacity=".25" />
        <g filter="url(#ink)">
          {shown.map((s, i) => {
            const c = INK[(i * 2 + Math.floor(i / 3)) % 3]
            const x = 74 + (i % 3) * 121 + (((i * 29) % 17) - 8)
            const y = 284 + Math.floor(i / 3) * gap + (((i * 43) % 31) - 11)
            return (
              <g key={i} transform={`translate(${x} ${y}) rotate(${((i * 37) % 38) - 19})`}>
                <motion.g initial={still ? false : { scale: 2.2, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.25 + i * 0.16, type: 'spring', stiffness: 520, damping: 24 }}>
                  <g fill="none" stroke={c} strokeWidth="4">{SHAPES[(i * 3 + Math.floor(i / 3)) % 4]}</g>
                  <g fill={c} textAnchor="middle" className="font-display">
                    <text y="1" fontSize={Math.min(17, 155 / s.subject.length)} fontWeight="800">{s.subject}</text>
                    <text y="18" fontSize="14" fontWeight="700">{s.code.replace(/^P(\d+)_(\d)$/, 'P$1, $2º sem')}</text>
                  </g>
                  <g transform="translate(-9 -33)" color={c}><LogoMark size={18} /></g>
                </motion.g>
              </g>
            )
          })}
        </g>
      </Stage>
      <Head className="top-[max(62px,8.5cqh)] flex items-end gap-3 text-navy-950">
        <p className="font-display text-[11.4cqh] leading-[0.8] font-bold tracking-tighter">{Math.round(n)}</p>
        <p className="font-display text-[2.85cqh] leading-[1.05] font-bold">{count === 1 ? 'prova carimbada' : 'provas carimbadas'}<br />no passaporte</p>
      </Head>
      <Foot className="text-navy-950">
        <p>O melhor carimbo: {fmt1(best)} em {bestSubject}.</p>
        <p className="mt-2 overflow-hidden font-mono text-[15px] whitespace-nowrap text-navy-800" aria-hidden>{`P<LERNPILOT<<ANO<LETIVO<${todayIso().slice(0, 4)}${'<'.repeat(20)}`}</p>
      </Foot>
    </>
  )
}

/** Take-off: the plane leaves the ground at the 1st-semester grade and levels at the 2nd. */
export function Climb({ subject, from, to }: { subject: string; from: number; to: number }) {
  const still = useReducedMotion()
  const delta = useCount(to - from, 1.2, 1)
  return (
    <>
      <Stage align="xMidYMax" label={`${subject}: de ${fmt1(from)} no 1º semestre para ${fmt1(to)} no 2º`}>
        <rect x="-70" width="530" height="844" fill="#2563eb" />
        <rect x="-70" y="470" width="530" height="374" fill="#4f86f7" />
        <rect x="-70" y="600" width="530" height="244" fill="#8fb4ff" />
        <Cloud x={262} y={250} s={1.5} fill="#4f86f7" />
        <Cloud x={-46} y={420} s={1.7} fill="#dbe7ff" />
        <Cloud x={270} y={560} s={1.3} />
        <path d="M-70 660 C-30 640 0 650 20 668 C60 640 120 650 170 676 C230 640 320 630 390 672 L460 650 V740 H-70Z" fill="#12398a" />
        <Tower x={322} y={700} fill="#071a44" />
        <path d="M214 700 V672 Q248 650 282 672 V700Z" fill="#071a44" />
        <rect x="-70" y="682" width="530" height="162" fill="#04102b" />
        <path className="[@media(max-height:740px)]:hidden" d="M-70 692 H460" stroke="#fff" strokeWidth="4" strokeDasharray="34 20" />
        <defs>
          <linearGradient id="trail" gradientUnits="userSpaceOnUse" x1="-60" x2="126" y1="0" y2="0">
            <stop offset="0" stopColor="#fff" stopOpacity="0" />
            <stop offset="1" stopColor="#fff" />
          </linearGradient>
        </defs>
        {/* the trail follows the flight path, straight out of the tail */}
        <motion.path d="M-70 566 C -10 552, 60 516, 128 487" fill="none" stroke="url(#trail)" strokeWidth="6" strokeLinecap="round" initial={{ pathLength: still ? 1 : 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.6, delay: 0.3, ease }} />
        <g className="font-display" fill="#fff">
          <rect x="16" y="592" width="112" height="58" rx="8" fill="#071a44" />
          <path d="M34 648 V684" stroke="#071a44" strokeWidth="5" />
          <text x="28" y="618" fontSize="24" fontWeight="700">{fmt1(from)}</text>
          <text x="28" y="640" fontSize="16">1º semestre</text>
        </g>
        <motion.g initial={still ? false : { x: -230, y: 214, rotate: 22 }} animate={{ x: 0, y: 0, rotate: 0 }} transition={{ duration: 1.9, delay: 0.3, ease }} style={{ transformOrigin: '250px 437px' }}>
          <g transform="translate(98 446) rotate(-22) scale(1.16)">
            {/* the wheels go up once it is off the ground */}
            <motion.g initial={{ y: still ? -22 : 0 }} animate={{ y: -22 }} transition={{ duration: 0.6, delay: 1.1 }}><Gear /></motion.g>
            <SidePlane />
          </g>
        </motion.g>
        <motion.g className="font-display" initial={still ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.8 }}>
          <rect x="264" y="500" width="116" height="58" rx="8" fill="#f26b1d" />
          <text x="276" y="526" fontSize="24" fontWeight="700" fill="#04102b">{fmt1(to)}</text>
          <text x="276" y="548" fontSize="16" fontWeight="600" fill="#04102b">2º semestre</text>
        </motion.g>
      </Stage>
      <Head>
        <p className="font-display text-[12.3cqh] leading-[0.8] font-bold tracking-tighter">+{fmt1(delta)}</p>
        <h2 className="mt-[2.4cqh] font-display text-[3.5cqh] leading-[1.05] font-bold">{subject} decolou.</h2>
      </Head>
      <Foot className={FLOOR}>Foi a matéria que mais subiu do 1º para o 2º semestre.</Foot>
    </>
  )
}

/** Cockpit: the altimeter's needle climbs to the year's average; the orange bug on the rim is the goal. */
export function Average({ value, goal }: { value: number; goal: number }) {
  const v = useCount(value)
  const angle = (x: number) => -135 + x * 27
  const screws = (cx: number, cy: number, r: number) =>
    [45, 135, 225, 315].map((a) => <circle key={a} cx={cx + Math.cos((a * Math.PI) / 180) * r} cy={cy + Math.sin((a * Math.PI) / 180) * r} r="4" fill="#4f86f7" opacity=".5" />)
  return (
    <>
      <Stage label={`Média do ano: ${fmt1(value)} de 10. Meta: ${goal}`}>
        <rect x="-70" width="530" height="844" fill="#dbe7ff" />
        <rect x="-70" y="246" width="530" height="150" fill="#ffe6d5" />
        <Cloud x={-20} y={262} s={1.7} drift={14} />
        <Cloud x={250} y={236} s={1.5} drift={30} />
        <Cloud x={120} y={286} s={1.4} drift={20} />
        {/* glareshield and panel */}
        <path d="M-70 372 Q195 280 460 372 V844 H-70Z" fill="#04102b" />
        <path d="M-70 398 Q195 306 460 398 V844 H-70Z" fill="#0b2a63" />
        {/* neighbours, cut by the edge of the photo: artificial horizon and compass */}
        <g transform="translate(-18 618)">
          <circle r="66" fill="#04102b" />
          <path d="M-58 0 A58 58 0 0 1 58 0Z" fill="#4f86f7" transform="rotate(-12)" />
          <path d="M-58 0 A58 58 0 0 0 58 0Z" fill="#d9560f" transform="rotate(-12)" />
          <path d="M8 0 H40" stroke="#fff" strokeWidth="4" />
        </g>
        <g transform="translate(408 618)">
          <circle r="66" fill="#04102b" />
          {Array.from({ length: 24 }, (_, i) => <path key={i} d="M0 -58 V-48" stroke="#dbe7ff" strokeWidth={i % 6 ? 1.5 : 3} transform={`rotate(${i * 15})`} />)}
          <g transform="translate(-34 -18) rotate(-20)" color="#ff8a3d"><LogoMark size={34} /></g>
        </g>
        {screws(195, 534, 172)}
        <circle cx="195" cy="534" r="150" fill="#04102b" />
        <circle cx="195" cy="534" r="138" fill="#071a44" stroke="#12398a" strokeWidth="2" />
        {Array.from({ length: 51 }, (_, i) => (
          <path key={i} d={`M195 ${i % 5 ? 412 : 406} V${i % 5 ? 420 : 424}`} stroke="#fff" strokeWidth={i % 5 ? 1.5 : 4} opacity={i % 5 ? 0.5 : 1} transform={`rotate(${angle(i / 5)} 195 534)`} />
        ))}
        {Array.from({ length: 11 }, (_, i) => {
          const a = ((angle(i) - 90) * Math.PI) / 180
          return <text key={i} x={195 + Math.cos(a) * 92} y={542 + Math.sin(a) * 92} textAnchor="middle" fontSize="23" fontWeight="700" fill="#fff" className="font-display">{i}</text>
        })}
        <path d="M195 404 l-16 -25 h32z" fill="#f26b1d" transform={`rotate(${angle(goal)} 195 534)`} />
        <text x="195" y="628" textAnchor="middle" fontSize="14" fontWeight="600" fill="#8fb4ff">altitude</text>
        <g transform={`rotate(${angle(v)} 195 534)`}>
          <path d="M189 540 L195 418 L201 540Z" fill="#fff" />
          <path d="M191 540 L188 578 H202 L199 540Z" fill="#fff" />
        </g>
        <circle cx="195" cy="534" r="13" fill="#04102b" stroke="#fff" strokeWidth="5" />
      </Stage>
      <Head className="text-navy-950">
        <p className="font-display text-[13.2cqh] leading-[0.8] font-bold tracking-tighter">{fmt1(v)}</p>
        <h2 className="mt-[2.4cqh] font-display text-[3cqh] leading-[1.05] font-bold">foi sua altitude média no ano</h2>
      </Head>
      <Foot className={cn(FLOOR, 'before:bg-navy-800')}>{value >= goal ? `A marca laranja é a sua meta, ${goal}. Você voou ${fmt1(value - goal)} acima dela.` : `A marca laranja é a sua meta, ${goal}. O boletim mostra onde dá para ganhar altura.`}</Foot>
    </>
  )
}

/** Window seat: the blind is open by exactly the share of classes attended. */
export function Presence({ value }: { value: number }) {
  const still = useReducedMotion()
  const v = useCount(value)
  const closed = (1 - value / 100) * 336
  const win = (x: number) => (
    <g key={x} transform={`translate(${x} 0)`}>
      <rect x="-24" y="244" width="280" height="388" rx="124" fill="#fff" />
      <rect x="-24" y="252" width="280" height="388" rx="124" fill="#b9c9e6" opacity=".6" />
      <rect x="-14" y="248" width="260" height="376" rx="116" fill="#f4f7fc" />
      <g clipPath="url(#pane)">
        <rect y="268" width="232" height="336" fill="#1d4ed8" />
        <rect y="350" width="232" height="254" fill="#4f86f7" />
        <rect y="430" width="232" height="174" fill="#ff8a3d" />
        <rect y="500" width="232" height="104" fill="#ffd8b8" />
        <circle cx="70" cy="500" r="40" fill="#ffe6d5" />
        <Cloud x={-10} y={500} s={1.4} drift={36} />
        <Cloud x={110} y={540} s={1.6} drift={20} />
        {/* the wing, with the brand's orange tip */}
        <path d="M-30 604 L142 474 L172 472 L212 604Z" fill="url(#skin)" />
        <path d="M-30 604 L142 474 L147 473.7 L4 604Z" fill="#f4f7fc" />
        <path d="M150 604 L164 472.5 L172 472 L212 604Z" fill="#a9b9d6" />
        <path d="M150 604 L164 472.5 M157 538 L191 535 M160 508 L182 506" stroke="#6f84ac" strokeWidth="1.5" />
        <path d="M112 604 L155 473 M66 604 L149 473.5" stroke="#8fa3c8" strokeWidth="1" opacity=".7" />
        <path d="M184 568 L208 574 M174 518 L192 523" stroke="#6f84ac" strokeWidth="5" strokeLinecap="round" />
        <path d="M142 474 L172 472 L188 424 L179 424 C174 448 162 466 142 474Z" fill="#1d4ed8" />
        <path d="M172 472 L188 424 L184.5 424 L164 472.5Z" fill="#0b2a63" />
        <motion.g initial={still ? false : { y: 0 }} animate={{ y: closed - 336 }} transition={{ duration: 1.6, delay: 0.3, ease }}>
          <rect y="268" width="232" height="336" fill="#e6ecf7" />
          {[300, 340, 380, 420, 460, 500, 540].map((y) => <path key={y} d={`M0 ${y} H232`} stroke="#cfd9ec" strokeWidth="2" />)}
          <rect y="590" width="232" height="14" fill="#b9c9e6" />
          <rect x="92" y="593" width="48" height="7" rx="3.5" fill="#5b6b88" />
        </motion.g>
      </g>
      {/* covers the coloured fringe where the layers meet the clip */}
      <rect y="268" width="232" height="336" rx="102" fill="none" stroke="#f4f7fc" strokeWidth="3" />
    </g>
  )
  return (
    <>
      <Stage label={`Presença: ${Math.round(value)}% das aulas`}>
        <defs>
          <linearGradient id="skin" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor="#e6ecf7" />
            <stop offset="1" stopColor="#b4c2dc" />
          </linearGradient>
          <clipPath id="pane"><rect y="268" width="232" height="336" rx="102" /></clipPath>
        </defs>
        <rect x="-70" width="530" height="844" fill="#dfe6f2" />
        <path d="M-68 0 V844 M458 0 V844" stroke="#c3d0e8" strokeWidth="3" />
        {[-226, 79, 384].map(win)}
        {/* the row of seats in front */}
        {[-70, 132, 334].map((x) => (
          <g key={x} transform={`translate(${x} 0)`}>
            <path d="M-26 844 V716 Q-26 700 -8 696 C4 662 34 654 63 654 C92 654 122 662 134 696 Q152 700 152 716 V844Z" fill="#0b2a63" />
            <path d="M8 700 C10 668 36 660 63 660 C90 660 116 668 118 700 V716 Q63 724 8 716Z" fill="#f26b1d" />
          </g>
        ))}
        <rect x="-70" y="714" width="530" height="130" fill="#071a44" />
      </Stage>
      <Head className="top-[max(64px,9cqh)] text-navy-950">
        <p className="font-display text-[11.4cqh] leading-[0.8] font-bold tracking-tighter">{Math.round(v)}%</p>
        <h2 className="mt-[1.9cqh] font-display text-[2.85cqh] leading-[1.05] font-bold">das aulas, e você no lugar da janela</h2>
      </Head>
      <Foot className={cn(FLOOR, 'bottom-[max(62px,8cqh)] text-[16px] before:bg-navy-900')}>{value >= 90 ? 'Quase nunca perdeu o voo.' : 'A persiana abre no tanto de aulas que você viu.'}</Foot>
    </>
  )
}

/** Baggage belt: assignments handed in. */
export function Delivered({ count }: { count: number }) {
  const still = useReducedMotion()
  const n = useCount(count)
  const bags = ['#f26b1d', '#1d4ed8', '#ffd8b8', '#4f86f7', '#d9560f', '#dbe7ff']
  return (
    <>
      <Stage>
        <rect x="-70" width="530" height="844" fill="#071a44" />
        <rect x="-70" y="250" width="530" height="230" fill="#0b2a63" />
        <path d="M120 480 V330 H270 V480Z" fill="#04102b" />
        {[0, 1, 2, 3, 4, 5, 6].map((i) => <rect key={i} x={122 + i * 21} y="330" width="19" height="104" fill="#12398a" />)}
        <rect x="-70" y="566" width="530" height="70" fill="#1b2a4d" />
        <path d="M-70 600 H460" stroke="#33466f" strokeWidth="70" strokeDasharray="3 45" />
        <rect x="-70" y="636" width="530" height="26" fill="#f26b1d" />
        <rect x="-70" y="662" width="530" height="182" fill="#04102b" />
        <motion.g initial={still ? false : { x: 420 }} animate={{ x: 0 }} transition={{ duration: 2.4, ease }}>
          {bags.slice(0, 4).map((c, i) => {
            const h = [128, 96, 150, 84][i]
            return (
              <g key={i} transform={`translate(${14 + i * 94} ${606 - h})`}>
                <path d="M26 0 V-14 H56 V0" fill="none" stroke="#dbe7ff" strokeWidth="5" />
                <rect width="82" height={h} rx="10" fill={c} />
                <path d={`M20 6 V${h - 6} M62 6 V${h - 6}`} stroke="#04102b" strokeWidth="4" opacity=".25" />
                <rect x="30" y="18" width="22" height="30" rx="3" fill="#fff" />
                <g transform="translate(33 24)" color="#04102b"><LogoMark size={16} /></g>
              </g>
            )
          })}
        </motion.g>
      </Stage>
      <Head>
        <p className="font-display text-[13.2cqh] leading-[0.8] font-bold tracking-tighter">{Math.round(n)}</p>
        <h2 className="mt-[2.4cqh] font-display text-[3.3cqh] leading-[1.05] font-bold">lições despachadas</h2>
      </Head>
      <Foot>Todas entregues no Classroom.</Foot>
    </>
  )
}

/** The uniform: pilot wings pinned above the breast pocket, given by a fixed rule. */
export function Style({ title, why }: { title: string; why: string }) {
  const still = useReducedMotion()
  const feather = (f: number) => {
    const y = -20 + f * 10
    const L = 118 - f * 15
    return `M-30 ${y} C-62 ${y - 13} ${-30 - L * 0.75} ${y - 17 + f * 2} ${-30 - L} ${y - 12 + f * 4} C${-30 - L * 0.8} ${y + f * 2} -62 ${y + 5} -30 ${y + 10}Z`
  }
  return (
    <>
      <Stage>
        <defs>
          <pattern id="twill" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(38)">
            <rect width="7" height="7" fill="#0b2a63" />
            <rect width="3" height="7" fill="#0d3070" />
          </pattern>
          <linearGradient id="gold" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#ffe6d5" />
            <stop offset=".5" stopColor="#ff8a3d" />
            <stop offset="1" stopColor="#d9560f" />
          </linearGradient>
        </defs>
        <rect x="-70" width="530" height="844" fill="url(#twill)" />
        {/* lapel, with its notch, crossing the chest */}
        <path d="M250 0 L318 176 L282 214 L460 718 V0Z" fill="#071a44" />
        <path d="M250 0 L318 176 L282 214 L460 718" fill="none" stroke="#04102b" strokeWidth="4" />
        <path d="M258 0 L327 177 L292 215 L460 695" fill="none" stroke="#4f86f7" strokeWidth="1.5" strokeDasharray="6 5" opacity=".6" />
        {/* breast pocket */}
        <path d="M34 462 H318 V524 L176 556 L34 524Z" fill="#0b2a63" stroke="#04102b" strokeWidth="4" />
        <path d="M42 470 H310 V518 L176 547 L42 518Z" fill="none" stroke="#4f86f7" strokeWidth="1.5" strokeDasharray="6 5" opacity=".6" />
        <circle cx="176" cy="522" r="13" fill="url(#gold)" stroke="#04102b" strokeWidth="2" />
        <motion.g initial={still ? false : { scale: 1.9, opacity: 0, rotate: -14 }} animate={{ scale: 1, opacity: 1, rotate: 0 }} transition={{ delay: 0.3, type: 'spring', stiffness: 260, damping: 17 }} style={{ transformOrigin: '176px 366px' }}>
          <g transform="translate(176 366) scale(1.08)">
            {[1, -1].map((side) => (
              <g key={side} transform={`scale(${side} 1)`}>
                <g transform="translate(3 7)" fill="#04102b" opacity=".45">{[0, 1, 2, 3, 4].map((f) => <path key={f} d={feather(f)} />)}</g>
                {[4, 3, 2, 1, 0].map((f) => <path key={f} d={feather(f)} fill="url(#gold)" stroke="#8a3206" strokeWidth="1.5" />)}
              </g>
            ))}
            <circle r="46" cy="6" fill="#04102b" opacity=".45" />
            <circle r="44" fill="url(#gold)" />
            <circle r="37" fill="#071a44" />
            <g transform="translate(-29 -31)" color="#ffe6d5"><LogoMark size={58} /></g>
          </g>
        </motion.g>
      </Stage>
      <Head>
        <p className="max-w-[11ch] font-display text-[3.2cqh] leading-[1.1] font-semibold">Você ganhou seu brevê de piloto</p>
      </Head>
      <Foot>
        <h2 className="font-display text-[min(6.4cqh,13.6cqw)] leading-[0.95] font-bold tracking-tight">{title}</h2>
        <p className="mt-3">{why}</p>
      </Foot>
    </>
  )
}

/** Night landing: backdrop for the boarding pass. */
export const NightLanding = () => (
  <Stage align="xMidYMax">
    <defs>
      <linearGradient id="dusk" x1="0" x2="0" y1="0" y2="1">
        <stop offset="0" stopColor="#04102b" />
        <stop offset=".7" stopColor="#12398a" />
        <stop offset="1" stopColor="#d9560f" />
      </linearGradient>
    </defs>
    <rect x="-70" width="530" height="523" fill="url(#dusk)" />
    <rect x="-70" y="513" width="530" height="331" fill="#04102b" />
    <Runway y={513} night />
  </Stage>
)
