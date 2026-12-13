import { Eye, KeyRound, Laptop } from 'lucide-react'
import { motion, useReducedMotion, useScroll, useTransform, type MotionValue } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Brand, OrangeLines } from '@/components/brand'
import { ScrollIn } from '@/components/scroll-in'
import { ChromebookOpen } from '@/components/ui/chromebook-open'
import { PlanePreview } from '@/components/plane-preview' // temporary, ?aviao
import { LernpilotIntro } from '@/components/intro'
import { useStore } from '@/lib/store'
import { cn } from '@/lib/utils'

const YEAR = new Date().getFullYear()

const FEATURES = [
  { title: 'Boletim', text: 'Médias e faltas de cada matéria, direto do Lyceum. Nota abaixo de 6 aparece em destaque.' },
  { title: 'Provas', text: 'As provas marcadas no Classroom, na Agenda e no Lyceum, com quantos dias faltam.' },
  { title: 'Lições', text: 'As tarefas do Classroom por dia de entrega. As atrasadas ficam separadas.' },
  { title: 'Estatísticas', text: 'Média por matéria, evolução no semestre e faltas, em gráficos simples.' },
  { title: 'Avisos', text: 'Recados do Lyceum e comunicados das turmas, com os importantes primeiro.' },
  { title: 'Materiais', text: 'Docs e Slides das turmas e arquivos recentes do Drive, separados por matéria.' },
]

const STEPS = [
  'Entre com o usuário e a senha do Aluno Online, os mesmos do Lyceum.',
  'Escolha a conta Google da escola e permita só a leitura.',
  'Pronto: a central monta tudo sozinha. Para atualizar depois, clique em Sincronizar.',
]

const PRIVACY = [
  { icon: KeyRound, text: 'A senha do Lyceum é usada só para entrar no portal e não fica guardada.' },
  { icon: Eye, text: 'Só leitura: o Lernpilot nunca publica, entrega ou apaga nada nas suas contas.' },
  { icon: Laptop, text: 'Tudo fica salvo neste navegador, não num servidor. Um botão apaga tudo daqui.' },
]

const Btn = ({ to, children, primary }: { to: string; children: React.ReactNode; primary?: boolean }) =>
  primary ? (
    <Link to={to} className="btn-cta inline-flex min-h-12 items-center justify-center rounded-lg px-6 text-[15px] font-semibold text-white">
      {children}
    </Link>
  ) : (
    <a href={to} className="inline-flex min-h-12 items-center justify-center rounded-lg border border-white/25 px-6 text-[15px] font-semibold text-white transition-colors hover:bg-white/10">
      {children}
    </a>
  )

// The intro plays once per browser session (not again on every return to the home page), never with reduced motion
// or when the link points into the page; ?intro replays it. Decided once per page load: React may run a state
// initializer twice, and the second run would already find the session marked.
let introPending: boolean | undefined
const wantsIntro = () =>
  (introPending ??= (() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return false
    if (new URLSearchParams(window.location.search).has('intro')) return true
    if (window.location.hash || sessionStorage.getItem('sb:intro')) return false
    sessionStorage.setItem('sb:intro', '1')
    return true
  })())

export default function Landing() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [intro, setIntro] = useState(wantsIntro)
  const endIntro = useRef(() => {
    introPending = false
    setIntro(false)
  }).current
  const [introLeft, setIntroLeft] = useState(false) // the intro has started blending into the page
  const leaveIntro = useRef(() => setIntroLeft(true)).current
  const { profile } = useStore()
  const loc = useLocation()

  useEffect(() => {
    document.title = 'Lernpilot — sua escola inteira num lugar só'
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    // three.js loads after first paint; the hero copy never waits for it
    let stopPlanet = () => undefined as void
    let alive = true
    void import('@/components/planet-scene').then(({ mountPlanet }) => {
      if (alive && canvas.current) stopPlanet = mountPlanet(canvas.current, { reducedMotion: reduced, variant: new URLSearchParams(window.location.search).get('fundo') })
    })

    // Staggered reveal (hero copy, section heads and cards), once each
    const els = [...document.querySelectorAll<HTMLElement>('[data-reveal]')]
    let io: IntersectionObserver | null = null
    if (reduced) els.forEach((el) => el.classList.add('in'))
    else {
      io = new IntersectionObserver(
        (entries) =>
          entries.forEach((e) => {
            if (e.isIntersecting) {
              e.target.classList.add('in')
              io?.unobserve(e.target)
            }
          }),
        { threshold: 0.18, rootMargin: '0px 0px -8% 0px' },
      )
      els.forEach((el) => io!.observe(el))
    }

    // Smooth scroll (Lenis), skipped under reduced motion
    let lenis: { raf: (t: number) => void; destroy: () => void } | null = null
    let raf = 0
    if (!reduced)
      void import('lenis').then(({ default: Lenis }) => {
        lenis = new Lenis({ duration: 1.15, smoothWheel: true, touchMultiplier: 1.5 })
        const loop = (t: number) => {
          lenis?.raf(t)
          raf = requestAnimationFrame(loop)
        }
        raf = requestAnimationFrame(loop)
      })

    return () => {
      alive = false
      stopPlanet()
      io?.disconnect()
      cancelAnimationFrame(raf)
      lenis?.destroy()
    }
  }, [])

  useEffect(() => {
    if (loc.hash) document.querySelector(loc.hash)?.scrollIntoView()
  }, [loc.hash])

  const enter = profile ? '/central' : '/login'
  const enterLabel = profile ? 'Abrir minha central' : 'Entrar com minha conta'

  return (
    <div className="landing relative bg-ink text-white [color-scheme:dark]">
      {intro && <LernpilotIntro onLeave={leaveIntro} onDone={endIntro} />}
      {/* static backdrop (shows if WebGL is unavailable) + the planet */}
      <div className="fixed inset-0 z-0 bg-[radial-gradient(90%_60%_at_50%_110%,#1d4ed8_0%,#0b2a63_35%,#020a1c_70%)]" aria-hidden="true" />
      <canvas ref={canvas} className="pointer-events-none fixed inset-0 z-0 block h-screen w-screen data-[failed=true]:hidden" aria-hidden="true" />
      {/* phones: the books cannot move aside on a narrow screen, so they are dimmed to keep the text over them readable */}
      <div className="pointer-events-none fixed inset-0 z-0 bg-ink/45 md:hidden" aria-hidden="true" />

      <div className="relative z-[1]">
        <a href="#recursos" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-navy-950">
          Pular para o conteúdo
        </a>
        {/* HERO */}
        {/* while the intro plays the heading waits, and rises as the intro opens onto it */}
        <header className={cn('relative flex min-h-dvh flex-col bg-[radial-gradient(125%_62%_at_50%_-10%,rgba(2,10,28,.85)_0%,rgba(2,10,28,.3)_44%,transparent_68%)]', intro && !introLeft && '[&_.animate-rise]:[animation-play-state:paused]')}>
          <OrangeLines className="absolute inset-x-0 top-0 h-[78vh] w-full opacity-80" />
          {new URLSearchParams(window.location.search).has('aviao') && <PlanePreview />}
          <nav className="relative mx-auto flex w-full max-w-[1180px] items-center justify-between px-6 py-5" aria-label="Principal">
            <Brand className={cn('transition-opacity duration-700', intro && !introLeft && 'opacity-0')} />{/* shows with the rest of the hero after the intro */}
            <div className="hidden items-center gap-8 text-[14.5px] text-blue-100/75 md:flex">
              <a href="#recursos" className="hover:text-white">Recursos</a>
              <a href="#como" className="hover:text-white">Como funciona</a>
              <a href="#privacidade" className="hover:text-white">Privacidade</a>
            </div>
            <Link to={enter} className="inline-flex min-h-11 items-center rounded-lg border border-white/25 px-5 text-sm font-semibold text-white transition-colors hover:bg-white/10">
              {profile ? 'Minha central' : 'Entrar'}
            </Link>
          </nav>

          <HeroCopy className="relative flex flex-1 flex-col items-center justify-center px-6 text-center [transform:translateY(-8vh)]">
            <h1 style={{ animationDelay: '60ms' }} className="animate-rise max-w-[16ch] font-display text-[clamp(40px,6vw,76px)] leading-[1.02] font-bold tracking-[-0.03em] [text-shadow:0_2px_50px_rgba(0,0,0,.55)]">
              Toda a sua escola, num lugar <em className="text-flame-400 not-italic">só</em>.
            </h1>
            <p style={{ animationDelay: '180ms' }} className="animate-rise mt-6 max-w-[580px] text-[clamp(16px,2vw,19px)] leading-relaxed text-blue-100/80">
              Notas, provas, lições e avisos do Lyceum e do Google Classroom, organizados numa central só.
            </p>
            <div style={{ animationDelay: '300ms' }} className="animate-rise mt-10 flex w-full justify-center sm:w-auto">
              <Btn to={enter} primary>{enterLabel}</Btn>
            </div>
          </HeroCopy>
        </header>

        {/* CHROMEBOOK — the school's Chromebook opens as you scroll and its screen shows the real login page */}
        <section id="tela" aria-label="O Lernpilot aberto no Chromebook da escola">
          <ChromebookOpen
            title={
              <>
                Abra o Chromebook. <br /> <span className="text-blue-100/70">A escola inteira já está na tela.</span>
              </>
            }
            src="/img/login-screen.webp"
            alt="Tela de login do Lernpilot"
          />
        </section>

        {/* FEATURES */}
        <section id="recursos" className="mx-auto max-w-[1180px] px-6 py-[clamp(80px,12vw,150px)]">
          <ScrollIn className="panel rounded-xl p-[clamp(24px,4vw,48px)]" rise={60}>
            <h2 className="font-display text-[clamp(28px,3.8vw,42px)] leading-[1.08] font-bold tracking-tight">O que tem na central</h2>
            <div className="mt-8 grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map(({ title, text }, i) => (
                <ScrollIn key={title} i={(i % 3) + 1} className="border-t border-white/12 py-5">
                  <h3 className="font-display text-[18px] font-semibold">{title}</h3>
                  <p className="mt-1.5 text-[15px] leading-relaxed text-blue-100/70">{text}</p>
                </ScrollIn>
              ))}
            </div>
          </ScrollIn>
        </section>

        {/* HOW IT WORKS */}
        <section id="como" className="mx-auto max-w-[1180px] px-6 py-[clamp(56px,8vw,110px)]">
          <ScrollIn className="panel rounded-xl p-[clamp(24px,4vw,48px)]" rise={60}>
            <h2 className="font-display text-[clamp(28px,3.8vw,42px)] leading-[1.08] font-bold tracking-tight">Como funciona</h2>
            <Steps />
          </ScrollIn>
        </section>

        {/* PRIVACY */}
        <section id="privacidade" className="mx-auto max-w-[1180px] px-6 py-[clamp(56px,8vw,110px)]">
          <ScrollIn className="panel rounded-xl p-[clamp(24px,4vw,48px)]" rise={60}>
            <h2 className="font-display text-[clamp(28px,3.8vw,42px)] leading-[1.08] font-bold tracking-tight">Seus dados</h2>
            <div className="mt-10 grid gap-8 sm:grid-cols-3">
              {PRIVACY.map(({ icon: Icon, text }, i) => (
                <ScrollIn key={text} i={i + 1}>
                  <Icon className="h-7 w-7 text-flame-400" strokeWidth={1.75} aria-hidden="true" />
                  <p className="mt-4 max-w-[28ch] text-[17px] leading-relaxed text-blue-100/85">{text}</p>
                </ScrollIn>
              ))}
            </div>
          </ScrollIn>
        </section>

        {/* CTA + FOOTER */}
        <section id="cta" className="mx-auto max-w-[1180px] px-6 pt-[clamp(56px,8vw,110px)] pb-10">
          <ScrollIn className="mx-auto max-w-[760px]" grow={0.85}>
            <div className="panel rounded-xl px-[clamp(28px,5vw,64px)] py-[clamp(40px,6vw,64px)] text-center">
              <h2 className="font-display text-[clamp(30px,4.4vw,50px)] leading-[1.05] font-bold tracking-tight">Amanhã tem prova? Abra a central e confira.</h2>
              <ScrollIn i={1} className="mt-9 flex justify-center">
                <Btn to={enter} primary>{enterLabel}</Btn>
              </ScrollIn>
            </div>
          </ScrollIn>

          <footer className="mt-[clamp(64px,9vw,110px)] flex flex-wrap items-center justify-between gap-6 border-t border-white/10 pt-8 text-[14px] text-blue-100/60">
            <p>
              <Brand className="mr-3 inline-flex align-middle" />
              Não é um app oficial da escola. © {YEAR}
            </p>
            <Link to="/privacidade" className="inline-flex min-h-11 items-center hover:text-white">Privacidade e termos</Link>
          </footer>
        </section>
      </div>
    </div>
  )
}

/** Hero copy: as the page scrolls away from the top it lifts, shrinks a little and fades, so the Chromebook takes over. */
function HeroCopy({ className, children }: { className: string; children: React.ReactNode }) {
  const still = useReducedMotion()
  const { scrollY } = useScroll()
  const opacity = useTransform(scrollY, [0, 420], [1, 0])
  const y = useTransform(scrollY, [0, 420], [0, -110])
  const scale = useTransform(scrollY, [0, 420], [1, 0.94])
  return (
    <div className={className}>
      <motion.div className="flex flex-col items-center" style={still ? undefined : { opacity, y, scale }}>
        {children}
      </motion.div>
    </div>
  )
}

/**
 * "Como funciona", scrubbed by the scroll: the orange line draws from 1 to 3 as you scroll, and each number
 * fills in and its text rises the moment the line reaches it. Scrolling back undoes it.
 */
function Steps() {
  const ref = useRef<HTMLOListElement>(null)
  const still = !!useReducedMotion()
  const { scrollYProgress: p } = useScroll({ target: ref, offset: ['start 0.9', 'start 0.3'] })
  const line = useTransform(p, [0.1, 0.9], [0, 1])
  return (
    <ol ref={ref} className="relative mt-10 grid gap-8 sm:grid-cols-3">
      <motion.span aria-hidden="true" className="steps-line absolute top-[21px] left-[22px] hidden h-0.5 origin-left bg-flame-400 sm:block" style={still ? undefined : { scaleX: line }} />
      {STEPS.map((text, i) => (
        <Step key={text} p={p} i={i} still={still} text={text} />
      ))}
    </ol>
  )
}

function Step({ p, i, text, still }: { p: MotionValue<number>; i: number; text: string; still: boolean }) {
  const t = 0.1 + i * 0.4 // the moment the line (0.1 -> 0.9 over three evenly spaced numbers) reaches this one
  const fill = useTransform(p, [t - 0.04, t], ['#04102b', '#ff8a3d'])
  const ink = useTransform(p, [t - 0.04, t], ['#ff8a3d', '#04102b'])
  const pop = useTransform(p, [t - 0.04, t, t + 0.08], [1, 1.18, 1])
  const opacity = useTransform(p, [t - 0.14, t], [0.2, 1])
  const y = useTransform(p, [t - 0.14, t], [28, 0])
  return (
    <li className="relative">
      <motion.span
        style={still ? undefined : { backgroundColor: fill, color: ink, scale: pop }}
        className="grid h-11 w-11 place-items-center rounded-full border-2 border-flame-400 bg-flame-400 font-display text-[18px] font-bold text-navy-950"
      >
        {i + 1}
      </motion.span>
      <motion.p style={still ? undefined : { opacity, y }} className="mt-4 max-w-[26ch] text-[17px] leading-relaxed">
        {text}
      </motion.p>
    </li>
  )
}
