import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { t } from '../../i18n'
import * as THREE from 'three'
import { disposeObjects, loadLocalModel } from './modelLifecycle'

type Stage = 'load' | 'fly' | 'name' | 'out'
const NAME = 'lernpilot'
const TYPE = 55 // ms per letter: quick typing
const FLY = 3.2 // seconds of flight, from far away until the plane is square to the viewer, in the logo's pose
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
/** light: the page underneath is the light app (demo), so the sheet dissolves straight into it, without the night sky (design-site #10). */
export default function OriginalIntro({ onDone, onError, onLeave, light = false }: { onDone: () => void; onError: () => void; onLeave?: () => void; light?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const spot = useRef<HTMLDivElement>(null) // where the plane sits in the logo row
  const outAt = useRef(0)
  const [stage, setStage] = useState<Stage>('load')
  const [mark] = useState(() => Math.round(Math.min(innerHeight * 0.24, innerWidth * 0.26, 170)))

  useEffect(() => {
    let raf = 0
    let alive = true
    const controller = new AbortController()
    const dispose: (() => void)[] = []
    const fail = () => { if (alive) onError() }
    const timeout = window.setTimeout(fail, 6500)
    void (async () => {
      // Let a development Strict Mode remount release this effect first.
      await Promise.resolve()
      const el = canvas.current
      if (!alive || !el) return
      let [W, H] = [innerWidth, innerHeight]
      el.addEventListener('webglcontextlost', fail)
      dispose.push(() => el.removeEventListener('webglcontextlost', fail))
      const renderer = new THREE.WebGLRenderer({ canvas: el, alpha: true, antialias: true })
      dispose.push(() => { renderer.dispose(); renderer.forceContextLoss() })
      renderer.setPixelRatio(Math.min(1.75, devicePixelRatio))
      renderer.setSize(W, H, false)
      renderer.outputColorSpace = THREE.SRGBColorSpace
      renderer.toneMapping = THREE.ACESFilmicToneMapping
      const scene = new THREE.Scene()
      dispose.push(() => disposeObjects(scene))
      const key = new THREE.DirectionalLight(0xffffff, 3)
      key.position.set(-0.6, 1, 1.4)
      const rim = new THREE.DirectionalLight(0xff8a3d, 3) // the site's orange, from behind
      rim.position.set(1, 0.4, -1.2)
      scene.add(key, rim)
      // Narrow lens, so the front is nearly flat like the logo. At distance d the logo's 32-unit grid (0.32 here)
      // spans `mark` pixels: `unit` world units per pixel at the plane's resting depth.
      const unit = 0.32 / mark
      let d = (unit * H) / (2 * Math.tan((10 * Math.PI) / 180))
      const camera = new THREE.PerspectiveCamera(20, W / H, 0.05, 200)
      camera.position.set(0, 0.016, d)
      camera.lookAt(0, 0.016, 0)
      function resize() {
        ;[W, H] = [innerWidth, innerHeight]
        d = (unit * H) / (2 * Math.tan((10 * Math.PI) / 180))
        camera.aspect = W / H
        camera.position.z = d
        camera.updateProjectionMatrix()
        renderer.setSize(W, H, false)
      }
      addEventListener('resize', resize)
      dispose.push(() => removeEventListener('resize', resize))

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

      const plane = await loadLocalModel('/design-models/airplane.glb', controller.signal)
      scene.add(plane)
      if (!alive) { disposeObjects(plane); return }
      const prop = plane.getObjectByName('helice')
      plane.rotation.order = 'YXZ' // yaw, then pitch, then bank about the nose: the face-the-camera angles below are then exact

      // Stylised like the flat logo: three-tone cel shading in the brand colours, a navy outline (inverted hull)
      // and the mortarboard's tassel in the site's orange.
      const toon = new THREE.DataTexture(new Uint8Array([95, 95, 95, 255, 180, 180, 180, 255, 255, 255, 255, 255]), 3, 1, THREE.RGBAFormat)
      toon.minFilter = toon.magFilter = THREE.NearestFilter
      toon.needsUpdate = true
      const INK: Record<string, string> = { azul: '#1f48c9', motor: '#f4f7fc', vidro: '#bcd2fa', pneu: '#0b1e44' }
      // hex colours are sRGB; this renderer works in linear, and tone mapping would wash the flat tones out
      const lin = (hex: string) => new THREE.Color(hex)
      const outline = new THREE.MeshBasicMaterial({ color: lin('#04102b'), side: THREE.BackSide, toneMapped: false })
      outline.onBeforeCompile = (s) => {
        // model units: the plane node is scaled 0.1, so 0.035 here is about 2 px at the logo's size
        s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed += normalize(normal) * 0.035;')
      }
      const tassel = new Set<THREE.Object3D>()
      plane.getObjectByName('borla')?.traverse((o) => tassel.add(o))
      const meshes: THREE.Mesh[] = []
      plane.traverse((o) => (o as THREE.Mesh).isMesh && meshes.push(o as THREE.Mesh))
      const sourceMaterials = new Set<THREE.Material>()
      for (const m of meshes) {
        const src = m.material as THREE.MeshStandardMaterial
        sourceMaterials.add(src)
        const color = tassel.has(m) ? lin('#ff8a3d') : INK[src.name] ? lin(INK[src.name]) : src.color
        m.material = new THREE.MeshToonMaterial({ color, gradientMap: toon, toneMapped: false })
        m.add(new THREE.Mesh(m.geometry, outline))
      }
      sourceMaterials.forEach((material) => material.dispose())
      scene.add(new THREE.AmbientLight(0xffffff, 0.9))

      // Orange contrail: a ribbon through the plane's last positions, facing the camera, tapering to nothing.
      // Its width follows the distance to the camera, so it reads about the same on screen near and far.
      const TRAIL = 70
      const trailPts: InstanceType<typeof THREE.Vector3>[] = []
      const tPos = new Float32Array(TRAIL * 6)
      const tCol = new Float32Array(TRAIL * 8)
      const trailGeo = new THREE.BufferGeometry()
      trailGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3))
      trailGeo.setAttribute('color', new THREE.BufferAttribute(tCol, 4))
      const tri: number[] = []
      for (let i = 0; i < TRAIL - 1; i++) tri.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
      trailGeo.setIndex(tri)
      const trail = new THREE.Mesh(trailGeo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }))
      trail.frustumCulled = false
      scene.add(trail)
      const orange = new THREE.Color('#f26b1d')
      const [tan, side] = [new THREE.Vector3(), new THREE.Vector3()]
      const drawTrail = (head: InstanceType<typeof THREE.Vector3>, fade: number) => {
        trailPts.unshift(head.clone())
        if (trailPts.length > TRAIL) trailPts.pop()
        const n = trailPts.length
        for (let i = 0; i < TRAIL; i++) {
          const p = trailPts[Math.min(i, n - 1)]
          tan.subVectors(p, trailPts[Math.min(i + 1, n - 1)])
          side.subVectors(camera.position, p).cross(tan).normalize() // zero when the plane stands still: the ribbon vanishes
          const k = 1 - i / (TRAIL - 1)
          side.multiplyScalar(0.004 * k * ((camera.position.z - p.z) / d))
          tPos.set([p.x + side.x, p.y + side.y, p.z + side.z, p.x - side.x, p.y - side.y, p.z - side.z], i * 6)
          const a = k * fade * 0.85
          tCol.set([orange.r, orange.g, orange.b, a, orange.r, orange.g, orange.b, a], i * 8)
        }
        trailGeo.attributes.position.needsUpdate = true
        trailGeo.attributes.color.needsUpdate = true
      }

      // The flight: far behind and high on the left, one wide arc round to the right, then straight in to the logo's slot.
      // Offsets from that slot, in world units (the plane is 0.32 wide; the camera is d away).
      const PATH = [new THREE.Vector3(-8, 3, -55), new THREE.Vector3(8, 2.4, -28), new THREE.Vector3(1.2, 0.25, -6), new THREE.Vector3(0, 0, 0)]
      const bez = (u: number, o: InstanceType<typeof THREE.Vector3>) => {
        const v = 1 - u
        return o
          .copy(PATH[0]).multiplyScalar(v * v * v)
          .addScaledVector(PATH[1], 3 * v * v * u)
          .addScaledVector(PATH[2], 3 * v * u * u)
          .addScaledVector(PATH[3], u * u * u)
      }
      const [here, ahead, head] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
      const heading = (u: number) => {
        bez(Math.min(1, u + 0.004), ahead).sub(bez(Math.max(0, u - 0.004), here))
        return { yaw: Math.atan2(ahead.x, ahead.z), pitch: -Math.atan2(ahead.y, Math.hypot(ahead.x, ahead.z)) }
      }
      stars(0, 0)
      renderer.compile(scene, camera) // build the shaders before the clock starts, so the flight does not stutter
      window.clearTimeout(timeout)

      setStage((s) => (s === 'load' ? 'fly' : s))
      const start = performance.now()
      const frame = (now: number) => {
        const t = (now - start) / 1000
        const u = ease(t / FLY) // fast from far away, slowing to a stop exactly on its spot
        const out = outAt.current ? (now - outAt.current) / 1000 : 0
        // its place is the logo row's first slot, which slides left as the name is typed
        const r = spot.current?.getBoundingClientRect()
        const x = r ? (r.left + r.width / 2 - W / 2) * unit : 0
        const y = r ? 0.016 - (r.top + r.height / 2 - H / 2) * unit - 0.016 : 0
        // nose along the path, banking into each turn (roll follows how fast the heading swings), then square to the viewer
        const settle = 1 - Math.min(1, Math.max(0, (u - 0.8) / 0.2)) ** 2
        const h = heading(u)
        const turn = (heading(Math.min(1, u + 0.02)).yaw - h.yaw) / 0.02
        bez(u, head)
        // Bloons-like: one smooth swoop, banked gently into the turn, with a soft float (sized to its distance,
        // so it reads the same far and near) that fades out before it lands
        const far = (camera.position.z - head.z) / d
        const bob = 0.012 * far * Math.sin(u * Math.PI * 4) * (1 - u) ** 2
        plane.position.set(x + head.x, y + head.y + bob, head.z + d * 1.3 * Math.min(1.2, out / 0.75) ** 3)
        // at rest it faces the camera itself, not just the screen's normal: its slot is off-centre, so with zero
        // rotation the perspective would show a bit of its side. Pointing the nose at the camera shows it head-on.
        const toCam = camera.position.clone().sub(plane.position)
        const faceYaw = Math.atan2(toCam.x, toCam.z)
        const facePitch = -Math.atan2(toCam.y, Math.hypot(toCam.x, toCam.z))
        plane.rotation.set(
          h.pitch * settle + facePitch * (1 - settle),
          h.yaw * settle + faceYaw * (1 - settle),
          Math.max(-1.65, Math.min(1.65, -1.4 * turn)) * settle + 0.5 * Math.min(1, out * 2),
        )
        drawTrail(plane.position, Math.max(0, 1 - out * 4))
        if (prop) prop.rotation.z = Math.PI / 6 + 2 * Math.PI * 12 * ease(t / FLY) + 60 * out * out
        sky.opacity = Math.min(0.85, out * 6) // the stars only exist over the night sky, on the way out
        stars(70 * out * out, Math.min(9, 60 * out * out))
        renderer.render(scene, camera)
        if (renderer.getContext().isContextLost()) return fail()
        raf = requestAnimationFrame((time) => {
          try { frame(time) } catch { fail() }
        })
      }
      raf = requestAnimationFrame((time) => {
        try { frame(time) } catch { fail() }
      })
    })().catch(fail)
    return () => {
      alive = false
      controller.abort()
      window.clearTimeout(timeout)
      cancelAnimationFrame(raf)
      dispose.reverse().forEach((release) => release())
    }
  }, [mark, onError])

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
    const skip = (event: KeyboardEvent) => { if (event.key === 'Escape') setStage('out') }
    addEventListener('keydown', skip)
    return () => removeEventListener('keydown', skip)
  }, [])

  // leaving: the frame loop takes the plane and the stars away, and the page's heading starts rising
  const out = stage === 'out'
  useLayoutEffect(() => {
    if (!out) return
    outAt.current = performance.now()
    onLeave?.()
  }, [out, onLeave])

  const named = stage === 'name'
  return (
    <div onClick={() => setStage('out')} className={`fixed inset-0 z-[60] ${out ? 'pointer-events-none' : 'cursor-pointer'}`} role="presentation" data-lp-scene="intro" data-lp-renderer={stage === "load" ? "loading" : "webgl"}>
      {/* the page's own night sky, so leaving is seamless */}
      <div
        className="absolute inset-0 bg-[radial-gradient(90%_60%_at_50%_110%,#1d4ed8_0%,#0b2a63_35%,#020a1c_70%)] transition-opacity delay-300 duration-700"
        style={{ opacity: out || light ? 0 : 1 }}
      />
      {/* the light sheet with the school's orange lines; it clears fast on the way out, so the streaks run over the night */}
      <div className={`absolute inset-0 transition-opacity ${light ? 'duration-1000 ease-in-out' : 'duration-300'}`} style={{ opacity: out ? 0 : 1 }}>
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
      <div className="absolute inset-0 flex items-center justify-center text-[#04102b]" aria-label="Lernpilot" role="img">
        <div ref={spot} style={{ width: mark, height: mark }}>
        </div>
        {/* the name's full width is kept from the start (an invisible copy), so the plane lands straight on its
            final spot and the name is typed out to its right without moving it */}
        <div
          className="relative lp-original-intro-word font-bold tracking-[-0.03em] whitespace-nowrap transition-opacity duration-200"
          style={{ fontSize: mark * 0.46, lineHeight: 1, marginLeft: mark * 0.12, opacity: out ? 0 : 1 }}
        >
          <span className="invisible">{NAME}</span>
          <span className="absolute inset-y-0 left-0 flex items-center">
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
            style={{ opacity: named ? 1 : 0, animation: named ? 'lp-intro-caret .5s steps(1) infinite' : 'none' }}
          />
          </span>
        </div>
      </div>
      {!out && <button type="button" className="lp-landing-intro-skip" onClick={() => setStage('out')}>{t('Pular introdução')}</button>}
    </div>
  )
}
