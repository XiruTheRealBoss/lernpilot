import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { LogoMark } from '@/components/brand'

type Stage = 'load' | 'fly' | 'name' | 'out'
const NAME = 'lernpilot'
const TYPE = 55 // ms per letter: quick typing
const FLY = 2.3 // seconds of flight until the plane is square to the viewer, in the logo's pose
const STARS = 420
// [path, width, opacity] on a 1440 x 900 frame: a few of the school's curved lines, crossing behind the plane
const LINES: [string, number, number][] = [
  ['M-60 760 C 380 420, 900 330, 1500 470', 2, 0.7],
  ['M-40 120 C 420 380, 1000 460, 1500 160', 1.2, 0.35],
  ['M1500 820 C 1100 560, 600 520, -60 300', 0.9, 0.25],
]
const ease = (t: number) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3

/**
 * Lernpilot intro, played by the home page: on a light sheet crossed by the school's orange lines, the logo's 3D plane
 * flies in head-on from far away, settles in the logo's pose and the name is typed beside it; then the sheet clears
 * to the page's night sky and the plane flies on past the viewer while white streaks rush by (onLeave lets the page's
 * heading rise). A click or any key skips to that.
 */
export function LernpilotIntro({ onLeave, onDone }: { onLeave: () => void; onDone: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const spot = useRef<HTMLDivElement>(null) // where the plane sits in the logo row
  const outAt = useRef(0)
  const [stage, setStage] = useState<Stage>('load')
  const [failed, setFailed] = useState(false)
  const [mark] = useState(() => Math.round(Math.min(innerHeight * 0.24, innerWidth * 0.26, 170)))

  useEffect(() => {
    let raf = 0
    let alive = true
    let cleanup = () => {}
    const fail = () => {
      if (!alive) return
      setFailed(true) // no WebGL or no model: the flat logo and the name
      setStage('name')
    }
    void (async () => {
      const THREE = await import('three')
      const [{ GLTFLoader }, { RoomEnvironment }] = await Promise.all([
        import('three/examples/jsm/loaders/GLTFLoader.js'),
        import('three/examples/jsm/environments/RoomEnvironment.js'),
      ])
      const el = canvas.current
      if (!alive || !el) return
      const [W, H] = [innerWidth, innerHeight]
      const renderer = new THREE.WebGLRenderer({ canvas: el, alpha: true, antialias: true })
      renderer.setPixelRatio(Math.min(2, devicePixelRatio))
      renderer.setSize(W, H, false)
      renderer.physicallyCorrectLights = true
      renderer.outputEncoding = THREE.sRGBEncoding
      renderer.toneMapping = THREE.ACESFilmicToneMapping
      const scene = new THREE.Scene()
      const pmrem = new THREE.PMREMGenerator(renderer)
      scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
      const key = new THREE.DirectionalLight(0xffffff, 3)
      key.position.set(-0.6, 1, 1.4)
      const rim = new THREE.DirectionalLight(0xff8a3d, 3) // the site's orange, from behind
      rim.position.set(1, 0.4, -1.2)
      scene.add(key, rim)
      // Narrow lens, so the front is nearly flat like the logo. At distance d the logo's 32-unit grid (0.32 here)
      // spans `mark` pixels: `unit` world units per pixel at the plane's resting depth.
      const unit = 0.32 / mark
      const d = (unit * H) / (2 * Math.tan((10 * Math.PI) / 180))
      const camera = new THREE.PerspectiveCamera(20, W / H, 0.05, 200)
      camera.position.set(0, 0.016, d)
      camera.lookAt(0, 0.016, 0)

      // stars: a dot each, and a streak behind it that only has length while leaving
      const at = new Float32Array(STARS * 3)
      for (let i = 0; i < STARS; i++) at.set([(Math.random() - 0.5) * 9, (Math.random() - 0.5) * 6, -34 + Math.random() * 34], i * 3)
      const streaks = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(STARS * 6), 3))
      const sky = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false })
      scene.add(new THREE.LineSegments(streaks, sky))
      const stars = (shift: number, streak: number) => {
        const s = streaks.attributes.position
        for (let i = 0; i < STARS; i++) {
          const [x, y, z] = [at[i * 3], at[i * 3 + 1], at[i * 3 + 2] + shift]
          s.setXYZ(i * 2, x, y, z)
          s.setXYZ(i * 2 + 1, x, y, z - streak)
        }
        s.needsUpdate = true
      }

      const plane = (await new GLTFLoader().loadAsync('/models/aviao-preview.glb')).scene
      if (!alive) return renderer.dispose()
      const prop = plane.getObjectByName('helice')
      scene.add(plane)
      stars(0, 0)
      renderer.compile(scene, camera) // build the shaders before the clock starts, so the flight does not stutter
      cleanup = () => {
        cancelAnimationFrame(raf)
        pmrem.dispose()
        renderer.dispose()
      }

      setStage((s) => (s === 'load' ? 'fly' : s))
      const start = performance.now()
      const frame = (now: number) => {
        const t = (now - start) / 1000
        const left = 1 - ease(t / FLY)
        const out = outAt.current ? (now - outAt.current) / 1000 : 0
        // its place is the logo row's first slot, which slides left as the name is typed
        const r = spot.current?.getBoundingClientRect()
        const x = r ? (r.left + r.width / 2 - W / 2) * unit : 0
        const y = r ? 0.016 - (r.top + r.height / 2 - H / 2) * unit - 0.016 : 0
        // in from far away, up and to the right, banking and swaying until it settles square to the viewer; out past them
        plane.position.set(x + 0.5 * left, y + 0.22 * left + 0.02 * Math.sin(t * 5) * left, -14 * left + d * 1.3 * Math.min(1.2, out / 0.75) ** 3)
        plane.rotation.set(0.12 * left * Math.sin(t * 3), -0.35 * left, 0.7 * left + 0.08 * Math.sin(t * 4) * left + 0.5 * Math.min(1, out * 2))
        if (prop) prop.rotation.z = Math.PI / 6 + 2 * Math.PI * 12 * ease(t / FLY) + 60 * out * out
        sky.opacity = Math.min(0.85, out * 6) // the stars only exist over the night sky, on the way out
        stars(70 * out * out, Math.min(9, 60 * out * out))
        renderer.render(scene, camera)
        raf = requestAnimationFrame(frame)
      }
      raf = requestAnimationFrame(frame)
    })().catch(fail)
    return () => {
      alive = false
      cleanup()
    }
  }, [mark])

  // the stages are timed from the moment the plane starts flying
  useEffect(() => {
    const [ms, next]: [number, Stage | 'done' | null] =
      stage === 'fly' ? [FLY * 1000, 'name'] : stage === 'name' ? [NAME.length * TYPE + 1200, 'out'] : stage === 'out' ? [1000, 'done'] : [0, null]
    if (!next) return
    const timer = setTimeout(() => (next === 'done' ? onDone() : setStage(next)), ms)
    return () => clearTimeout(timer)
  }, [stage, onDone])

  // skip on a click or any key
  useEffect(() => {
    const skip = () => setStage('out')
    addEventListener('keydown', skip)
    return () => removeEventListener('keydown', skip)
  }, [])

  // leaving: the frame loop takes the plane and the stars away, and the page's heading starts rising
  const out = stage === 'out'
  useLayoutEffect(() => {
    if (!out) return
    outAt.current = performance.now()
    onLeave()
  }, [out, onLeave])

  const named = stage === 'name'
  return (
    <div onClick={() => setStage('out')} className={`fixed inset-0 z-[60] ${out ? 'pointer-events-none' : 'cursor-pointer'}`} role="presentation">
      {/* the page's own night sky, so leaving is seamless */}
      <div
        className="absolute inset-0 bg-[radial-gradient(90%_60%_at_50%_110%,#1d4ed8_0%,#0b2a63_35%,#020a1c_70%)] transition-opacity delay-300 duration-700"
        style={{ opacity: out ? 0 : 1 }}
      />
      {/* the light sheet with the school's orange lines; it clears fast on the way out, so the streaks run over the night */}
      <div className="absolute inset-0 transition-opacity duration-300" style={{ opacity: out ? 0 : 1 }}>
        <div className="absolute inset-0 bg-[radial-gradient(70%_60%_at_50%_45%,#ffffff_0%,#eef3fb_60%,#dfe7f4_100%)]" />
        <svg viewBox="0 0 1440 900" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden="true">
          {LINES.map(([d, width, opacity], i) => (
            <path
              key={d}
              d={d}
              pathLength={1}
              fill="none"
              stroke="#f26b1d"
              strokeWidth={width}
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
              strokeDasharray="1"
              style={{ strokeDashoffset: stage === 'load' ? 1 : 0, opacity, transition: `stroke-dashoffset 1.9s cubic-bezier(.2,.7,.2,1) ${i * 0.14}s` }}
            />
          ))}
        </svg>
      </div>
      <canvas ref={canvas} className="absolute inset-0 h-full w-full transition-opacity delay-[650ms] duration-300" style={{ opacity: out ? 0 : 1 }} aria-hidden="true" />
      <div className="absolute inset-0 flex items-center justify-center text-navy-950" aria-label="Lernpilot" role="img">
        <div ref={spot} style={{ width: mark, height: mark }}>
          {failed && <LogoMark size={mark} className="text-[#1F48C9]" />}
        </div>
        {/* the name is typed out from the plane to its last letter, the plane making room as it goes */}
        <div
          className="flex items-center font-display font-bold tracking-[-0.03em] whitespace-nowrap transition-[margin,opacity] duration-200"
          style={{ fontSize: mark * 0.46, lineHeight: 1, marginLeft: named ? mark * 0.12 : 0, opacity: out ? 0 : 1 }}
        >
          {[...NAME].map((letter, i) => (
            <span
              key={i}
              className="inline-block overflow-hidden"
              style={{ maxWidth: named || out ? '1em' : 0, opacity: named || out ? 1 : 0, transition: `max-width 70ms linear ${i * TYPE}ms, opacity 50ms linear ${i * TYPE}ms` }}
            >
              {letter}
            </span>
          ))}
          <span
            className="ml-[0.04em] inline-block h-[0.82em] w-[0.07em] rounded-full bg-[#ff8a3d]"
            style={{ opacity: named ? 1 : 0, animation: named ? 'intro-caret .5s steps(1) infinite' : 'none' }}
          />
        </div>
      </div>
      <style>{'@keyframes intro-caret { 50% { opacity: 0 } }'}</style>
      <span className="absolute bottom-6 left-1/2 -translate-x-1/2 text-[13px] text-navy-950/45 transition-opacity" style={{ opacity: out ? 0 : 1 }}>
        Clique para pular
      </span>
    </div>
  )
}
