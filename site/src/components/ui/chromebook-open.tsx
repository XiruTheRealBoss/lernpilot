import { motion, useReducedMotion, useScroll, useTransform, type MotionValue } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Material, Mesh, MeshPhysicalMaterial, Object3D, Texture } from 'three'
import { cn } from '@/lib/utils'

/**
 * The school's Chromebook (black Acer) as the user's own 3D model, public/models/chromebook.glb.
 * The section stays pinned while the page scrolls: the closed Chromebook is seen from above, its lid opens
 * on the hinge, the view comes round to the front, the heading makes way and the Chromebook grows to fill
 * the screen, which turns on showing `src`. Once open it leans a few degrees towards the mouse.
 * The only change to the model is the screen picture: the login page replaces the wallpaper.
 */

const MODEL = '/models/chromebook.glb'
const SCREEN_GLOW = 1 // emissive strength of the lit screen; the model ships 1.28, which washes the page out
const SCREEN_LIGHT = 5 // light the lit screen throws on the keyboard
const TILT = { yaw: 0.22, pitch: 0.08 } // radians, with the mouse at the window's edge
const FLOAT = { lift: 0.009, pitch: 0.05, roll: 0.06, yaw: 0.18 } // the open Chromebook's slow drift on its own: lift in model units (it is 0.3 wide), turns in radians
const MARGIN = { x: 0.03, y: 0.08 } // empty border kept round the Chromebook, as a share of the canvas: room for it to float
const span = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)))
const smooth = (t: number) => (1 - Math.cos(Math.PI * t)) / 2

/** What happens over the pinned scroll (0 to 1). */
const timeline = (t: number) => ({
  lid: smooth(span(t, 0.06, 0.72)), // the lid opens
  view: smooth(span(t, 0, 0.72)), // the camera comes round to the front
  grow: smooth(span(t, 0.52, 0.9)), // the heading has gone: the Chromebook takes the whole height
  screen: span(t, 0.5, 0.86), // the screen turns on
  follow: smooth(span(t, 0.6, 1)), // it leans towards the mouse and drifts only once it is open
})
const STILL = { lid: 1, view: 1, grow: 0, screen: 1, follow: 0 } // reduced motion: open, below the heading, no leaning

// How the Chromebook arrives when its section comes into view (the user picked "pouso"): it falls onto the desk,
// turning, and settles softly (the user asked for no bounce). The drop is along the camera's towards-the-viewer
// direction, mostly up as the camera starts above it, in model units (it is 0.3 wide); turns in radians round its middle.
const ARRIVAL_MS = 1500
const easeOut = (t: number) => 1 - (1 - t) ** 3
const arrival = (t: number) => ({ drop: 0.55 * (1 - easeOut(t)), ry: 0.9 * (1 - easeOut(t)), rz: 0.25 * (1 - easeOut(t)) })

// soft contact shadow under the base, from the user's viewer (chromebook-viewer.html), darkened for the dark page
const BLOB = {
  vertexShader: 'varying vec2 point; void main() { point = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `varying vec2 point;
    uniform float fade;
    void main() {
      vec2 delta = abs(point - vec2(.50, .53)) / vec2(.36, .30);
      float edge = pow(pow(delta.x, 3.4) + pow(delta.y, 3.4), 1. / 3.4);
      gl_FragColor = vec4(0., 0., .01, fade * .4 * (1. - smoothstep(.34, 1.26, edge)));
    }`,
}

/**
 * Draws the model into `canvas`, posed for scroll progress `p` (null: reduced motion). `textBottom` says, in
 * CSS pixels from the canvas top, where the heading ends. Returns the cleanup.
 */
function mountChromebook(canvas: HTMLCanvasElement, p: MotionValue<number> | null, screenSrc: string, textBottom: () => number, onFail: () => void) {
  let disposed = false
  let cleanup = () => {}
  void (async () => {
    const THREE = await import('three')
    const [{ GLTFLoader }, { RectAreaLightUniformsLib }] = await Promise.all([
      import('three/examples/jsm/loaders/GLTFLoader.js'),
      import('three/examples/jsm/lights/RectAreaLightUniformsLib.js'),
    ])
    if (disposed) return
    let renderer: InstanceType<typeof THREE.WebGLRenderer>
    try {
      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true })
    } catch {
      return onFail()
    }
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
    renderer.setClearColor(0, 0)
    // three 0.143: physically correct lights make the intensities mean what they mean in newer three
    renderer.physicallyCorrectLights = true
    renderer.outputEncoding = THREE.sRGBEncoding
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    RectAreaLightUniformsLib.init()
    const scene = new THREE.Scene()

    // Reflections come from a dark studio with three softboxes, so the plastic mirrors darkness and a few
    // bright panels, as in a product photo. A bright room lights every face alike, which is what looked like clay.
    const studio = new THREE.Scene()
    const surround = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.006, 0.009, 0.02), side: THREE.BackSide })
    studio.add(new THREE.Mesh(new THREE.SphereGeometry(6, 32, 16), surround))
    const softbox = (w: number, h: number, glow: number, r: number, g: number, b: number, x: number, y: number, z: number) => {
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(r * glow, g * glow, b * glow), side: THREE.DoubleSide }))
      panel.position.set(x, y, z)
      panel.lookAt(0, 0, 0)
      studio.add(panel)
    }
    softbox(3, 2, 5, 1, 0.95, 0.88, -2.2, 3, 2) // key, above front-left
    softbox(0.7, 3.2, 4, 0.62, 0.75, 1, 2.6, 1.6, -2.4) // rim strip behind right, the page's blue
    softbox(2, 1, 1, 0.85, 0.9, 1, 3.2, 0.4, 2.2) // weak fill, right
    const pmrem = new THREE.PMREMGenerator(renderer)
    const env = pmrem.fromScene(studio, 0.02).texture
    pmrem.dispose()
    studio.traverse((o) => {
      const m = o as Mesh
      if (!m.isMesh) return
      m.geometry.dispose()
      ;(m.material as Material).dispose()
    })
    scene.environment = env

    // The key light is high and behind, like a ceiling lamp over the desk: the lid throws its shadow on the
    // keyboard and the whole Chromebook one on the floor in front. The viewer's key light, from the front-left,
    // stays as a softer front light without shadows; a blue rim from behind outlines the Chromebook against the
    // dark page; a weak fill keeps the right side from going black.
    const key = new THREE.DirectionalLight(new THREE.Color(1, 0.95, 0.88), 2.4)
    key.position.set(-0.2, 0.75, -0.6)
    const front = new THREE.DirectionalLight(new THREE.Color(1, 0.96, 0.9), 1.5) // fills the shadows, so they stay soft
    front.position.set(-0.42, 0.69, 0.42)
    key.castShadow = true
    key.shadow.mapSize.set(2048, 2048)
    Object.assign(key.shadow.camera, { left: -0.45, right: 0.45, top: 0.45, bottom: -0.45, near: 0.05, far: 2 }) // wide enough for the lid's shadow on the floor
    key.shadow.camera.updateProjectionMatrix()
    key.shadow.normalBias = 0.00043
    key.shadow.bias = -0.00015
    const rim = new THREE.DirectionalLight(new THREE.Color(0.62, 0.75, 1), 1.6)
    rim.position.set(0.35, 0.5, -0.8)
    const fill = new THREE.DirectionalLight(new THREE.Color(0.8, 0.88, 1), 0.3)
    fill.position.set(0.7, 0.15, 0.6)
    scene.add(key, front, rim, fill)
    const camera = new THREE.PerspectiveCamera(28, 1, 0.01, 10)

    const [gltf, shot] = await Promise.all([new GLTFLoader().loadAsync(MODEL), new THREE.TextureLoader().loadAsync(screenSrc)]).catch(() => [null, null] as const)
    const quit = () => {
      env.dispose()
      key.dispose()
      renderer.dispose()
      if (!disposed) onFail()
    }
    if (disposed || !gltf || !shot) return quit()
    const model = gltf.scene
    let hinge: Object3D | undefined
    let panel: Mesh | undefined
    const aniso = renderer.capabilities.getMaxAnisotropy()
    model.traverse((o) => {
      if (/dobradi/.test(o.name) && o.children.length) hinge = o // the lid group; GLTFLoader rewrites spaces and dots in names
      const mesh = o as Mesh
      if (!mesh.isMesh) return
      if (/painel_emissivo/.test(o.name)) panel = mesh
      mesh.castShadow = !/painel_emissivo|Logotipo|Adesivo|Reflexo_da_lente/i.test(o.name) // thin layers on other parts would only add shadow acne
      mesh.receiveShadow = mesh !== panel
      for (const m of [mesh.material].flat())
        for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.anisotropy = aniso // sharp key letters and lid weave seen at a slant
    })
    const screen = panel?.material as MeshPhysicalMaterial | undefined
    if (!hinge || !panel || !screen) {
      model.traverse((o) => (o as Mesh).isMesh && (o as Mesh).geometry.dispose())
      return quit()
    }
    // the login page goes on the panel: glTF textures are not flipped; the panel is 16:9, the picture 16:10, so keep its top
    shot.flipY = false
    shot.encoding = THREE.sRGBEncoding
    shot.anisotropy = aniso
    const img = shot.image as HTMLImageElement
    shot.repeat.set(1, (img.width * 9) / 16 / img.height)
    screen.emissiveMap?.dispose()
    screen.emissiveMap = shot
    screen.toneMapped = false // the page keeps its real colours
    screen.needsUpdate = true

    // Compiling the model's 9 shader programs froze the page for 1-3 s when the site opened. Now every other material
    // gets the same texture slots (1x1 neutral stand-ins where the model has none) and no clearcoat (only the lid had a
    // faint one, 0.12), so 19 materials share one program; the see-through logo is drawn from the front only, since a
    // two-sided see-through material is drawn twice in three 0.143, each pass with a program of its own.
    const pixel = (r: number, g: number, b: number) => {
      const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1)
      t.needsUpdate = true
      return t
    }
    const white = pixel(255, 255, 255)
    const flat = pixel(128, 128, 255) // a normal pointing straight out: no bumps
    const black = pixel(0, 0, 0)
    model.traverse((o) => {
      const m = (o as Mesh).material as MeshPhysicalMaterial | undefined
      if (!m || m === screen) return
      m.map ??= white
      m.normalMap ??= flat
      m.roughnessMap ??= white
      m.metalnessMap ??= white
      m.emissiveMap ??= black
      m.clearcoat = 0
      if (m.transparent) m.side = THREE.FrontSide
    })

    // the lit screen casts its light on the keyboard: an area light the size of the panel, just in front of it
    panel.geometry.computeBoundingBox()
    const size = panel.geometry.boundingBox!.getSize(new THREE.Vector3()).multiply(panel.getWorldScale(new THREE.Vector3()))
    const glow = new THREE.RectAreaLight(new THREE.Color(0.78, 0.86, 1), 0, size.x, size.z)
    glow.position.copy(panel.position).add(new THREE.Vector3(0, 0.02, 0))
    glow.rotation.x = Math.PI / 2 // a RectAreaLight shines along its -z; this points it out of the screen (+y in the lid)
    hinge.add(glow)

    const OPEN = hinge.rotation.x // the model is saved open
    const CLOSED = Math.PI - 0.015 // lid down on the keys
    const box = new THREE.Box3().setFromObject(model)
    const centre = box.getCenter(new THREE.Vector3())
    // everything hangs from a pivot in the open Chromebook's middle, so leaning turns it in place
    const pivot = new THREE.Group()
    pivot.position.copy(centre)
    model.position.sub(centre)
    // On an unseen floor: a soft contact shadow under the base, and the key light's cast shadow, fading out with the
    // distance so it never ends in a hard edge in empty space.
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(0.47, 0.36), new THREE.ShaderMaterial({ ...BLOB, uniforms: { fade: { value: 1 } }, transparent: true, depthWrite: false }))
    const cast = new THREE.ShadowMaterial({ opacity: 0.3, depthWrite: false })
    cast.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec2 vFloor;\nvoid main() {\n  vFloor = position.xy;')
      sh.fragmentShader = sh.fragmentShader
        .replace('void main() {', 'varying vec2 vFloor;\nvoid main() {')
        .replace('opacity * ( 1.0 - getShadowMask() )', 'opacity * ( 1.0 - getShadowMask() ) * ( 1.0 - smoothstep( 0.12, 0.44, length( vFloor ) ) )')
    }
    const catcher = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), cast)
    catcher.receiveShadow = true
    for (const [floor, below] of [[blob, 0.0004], [catcher, 0.0002]] as const) {
      floor.rotation.x = -Math.PI / 2
      floor.position.set(-centre.x, box.min.y - centre.y - below, -centre.z)
      pivot.add(floor)
    }
    const entry = new THREE.Group() // carries the entrance, so the floor shadows stay put
    entry.add(model)
    pivot.add(entry)
    scene.add(pivot)

    // GPU work in short steps before the first picture: one texture upload per frame, then the shaders
    const textures = new Set<Texture>()
    pivot.traverse((o) => {
      for (const m of [(o as Mesh).material ?? []].flat()) for (const v of Object.values(m)) if (v instanceof THREE.Texture) textures.add(v)
    })
    for (const t of textures) {
      renderer.initTexture(t)
      await new Promise(requestAnimationFrame)
      if (disposed) return quit()
    }
    renderer.compile(scene, camera)

    // Camera on a sphere round the model. Closed: from above and behind the hinge, so the lid's acer and
    // chromebook marks read upright. It circles round to the front (the user's "frente" preset) as the lid opens.
    const FROM = { azimuth: Math.PI, polar: 0.35 }
    const TO = { azimuth: Math.atan2(0.3, 1), polar: Math.acos(0.42 / Math.hypot(0.3, 0.42, 1)) }
    const look = new THREE.Spherical()
    const target = new THREE.Vector3()
    const corners = Array.from({ length: 8 }, () => new THREE.Vector3())
    let W = 0
    let H = 0
    let top = 0 // where the room below the heading starts, CSS pixels from the canvas top
    let fitBelow = 1 // camera distance that fits the open Chromebook below the heading
    let fitFull = 1 // ... and in the whole canvas

    const pose = (lid: number, view: number) => {
      hinge!.rotation.x = CLOSED + (OPEN - CLOSED) * lid
      pivot.rotation.set(0, 0, 0)
      entry.position.set(0, 0, 0)
      entry.rotation.set(0, 0, 0)
      model.position.y = -centre.y
      pivot.updateMatrixWorld(true)
      box.setFromObject(model).getCenter(target)
      look.phi = FROM.polar + (TO.polar - FROM.polar) * view
      look.theta = FROM.azimuth + (TO.azimuth - FROM.azimuth) * view
    }
    const place = (distance: number) => {
      look.radius = distance
      camera.position.setFromSpherical(look).add(target)
      camera.lookAt(target)
      camera.updateMatrixWorld()
    }
    /** The model's box on screen, in normalised device coordinates, for the camera as placed (no view offset). */
    const onScreen = () => {
      let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity]
      corners.forEach((c, i) => {
        c.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(camera)
        ;[x0, x1, y0, y1] = [Math.min(x0, c.x), Math.max(x1, c.x), Math.min(y0, c.y), Math.max(y1, c.y)]
      })
      return { w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 }
    }
    /** Room for the Chromebook, in normalised device coordinates: below the heading (grow 0) or the whole canvas (grow 1). */
    const room = (grow: number) => {
      const y0 = Math.min(top, H * 0.55) * (1 - grow) + MARGIN.y * H // pixels from the top
      const y1 = H * (1 - MARGIN.y)
      return { w: 2 - 4 * MARGIN.x, h: ((y1 - y0) / H) * 2, cy: 1 - (y0 + y1) / H }
    }
    const overflow = (r: ReturnType<typeof room>, e: ReturnType<typeof onScreen>) => Math.max(e.w / r.w, e.h / r.h)
    const fit = (r: ReturnType<typeof room>) => {
      let d = 1
      for (let i = 0; i < 3; i++) {
        place(d)
        d *= overflow(r, onScreen()) // the picture shrinks in proportion to the distance, nearly
      }
      return d
    }

    let arrivedAt: number | null = null // when the entrance started
    const arriving = () => (!p ? 1 : arrivedAt === null ? 0 : Math.min(1, (performance.now() - arrivedAt) / ARRIVAL_MS))
    const off = new THREE.Vector3()
    const unturn = new THREE.Quaternion()
    const aim = { x: 0, y: 0 } // mouse, -1 to 1 across the window
    const tilt = { x: 0, y: 0 } // eased towards aim
    const draw = () => {
      const s = p ? timeline(p.get()) : STILL
      screen.emissiveIntensity = SCREEN_GLOW * s.screen
      glow.intensity = SCREEN_LIGHT * s.screen
      camera.clearViewOffset()
      pose(s.lid, s.view)
      const r = room(s.grow)
      let d = 1 / (1 / fitBelow + (1 / fitFull - 1 / fitBelow) * s.grow) // its size on screen grows evenly
      place(d)
      let e = onScreen()
      const over = overflow(r, e)
      if (over > 1) {
        place((d *= over)) // a mid-turn pose can be bigger on screen than the open one
        e = onScreen()
      }
      // shift the picture so the model's box sits in the middle of its room
      camera.setViewOffset(W, H, (e.cx * W) / 2, (-(e.cy - r.cy) * H) / 2, W, H)
      // After the framing, so none of this moves the camera: the slow float (smaller while closed), the mouse lean
      // once open, and the entrance. The shadows stay on the floor.
      const sec = performance.now() / 1000
      const drift = 0.6 + 0.4 * s.follow
      pivot.rotation.set(
        tilt.y * TILT.pitch * s.follow + Math.sin(sec * 0.9) * FLOAT.pitch * drift,
        tilt.x * TILT.yaw * s.follow + Math.sin(sec * 0.6) * FLOAT.yaw * drift,
        Math.sin(sec * 0.75 + 1) * FLOAT.roll * drift,
        'YXZ',
      )
      model.position.y = -centre.y + (1 + Math.sin(sec * 1.3)) * FLOAT.lift * drift
      const t = arriving()
      const a = arrival(t)
      entry.visible = t > 0
      off.set(0, 0, a.drop).applyQuaternion(camera.quaternion).applyQuaternion(unturn.copy(pivot.quaternion).invert())
      entry.position.copy(off)
      entry.rotation.set(0, a.ry, a.rz)
      const near = t > 0 ? Math.max(0, 1 - off.length() / 0.4) : 0 // the shadows darken as it gets to its place
      blob.material.uniforms.fade.value = near
      cast.opacity = 0.3 * near
      renderer.render(scene, camera)
    }

    // render while it is on screen: it always drifts a little
    let raf = 0
    let last = 0
    let visible = true
    const tick = (now: number) => {
      raf = 0
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60
      last = now
      const k = 1 - Math.exp(-4 * dt)
      tilt.x += (aim.x - tilt.x) * k
      tilt.y += (aim.y - tilt.y) * k
      draw()
      if (p || Math.abs(aim.x - tilt.x) + Math.abs(aim.y - tilt.y) > 0.001) kick()
      else last = 0
    }
    const kick = () => {
      if (!raf && visible && !disposed) raf = requestAnimationFrame(tick)
    }
    const resize = () => {
      W = canvas.clientWidth
      H = canvas.clientHeight
      if (!W || !H) return
      top = textBottom()
      renderer.setSize(W, H, false)
      camera.aspect = W / H
      camera.clearViewOffset()
      pose(1, 1)
      fitBelow = fit(room(0))
      fitFull = fit(room(1))
      kick()
    }
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      aim.x = (e.clientX / window.innerWidth) * 2 - 1
      aim.y = (e.clientY / window.innerHeight) * 2 - 1
      kick()
    }
    const onOut = (e: MouseEvent) => {
      if (e.relatedTarget) return // still inside the page
      aim.x = aim.y = 0
      kick()
    }
    if (p) {
      window.addEventListener('pointermove', onMove, { passive: true })
      window.addEventListener('mouseout', onOut)
    }
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting
      kick()
    })
    io.observe(canvas)
    // the entrance starts once the section's top has come up past 30% of the window, so the Chromebook's place is in view
    const entering = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting || arrivedAt !== null) return
        arrivedAt = performance.now()
        kick()
      },
      { rootMargin: '0px 0px -70% 0px' },
    )
    if (p) entering.observe(canvas)
    const ro = new ResizeObserver(resize)
    ro.observe(canvas)
    const stop = p?.on('change', kick)
    resize()
    canvas.dataset.ready = 'true'

    cleanup = () => {
      cancelAnimationFrame(raf)
      io.disconnect()
      entering.disconnect()
      ro.disconnect()
      stop?.()
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('mouseout', onOut)
      pivot.traverse((o) => {
        const mesh = o as Mesh
        if (!mesh.isMesh) return
        mesh.geometry.dispose()
        for (const m of [mesh.material].flat()) {
          for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose()
          m.dispose()
        }
      })
      env.dispose()
      key.dispose()
      renderer.dispose()
    }
  })()
  return () => {
    disposed = true
    cleanup()
  }
}

export function ChromebookOpen({ eyebrow, title, note, src, alt }: { eyebrow: string; title: ReactNode; note: string; src: string; alt: string }) {
  const track = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const text = useRef<HTMLDivElement>(null)
  const still = useReducedMotion()
  const [failed, setFailed] = useState(false)
  // 0 when the section reaches the top of the window and gets pinned, 1 when it is released
  const { scrollYProgress: p } = useScroll({ target: track, offset: ['start start', 'end end'] })
  // the heading makes way before the Chromebook grows into its place
  const fade = useTransform(p, [0.4, 0.62], [1, 0])
  const rise = useTransform(p, [0.4, 0.62], [0, -48])

  useEffect(() => {
    const el = canvas.current
    if (!el) return
    let stop = () => {}
    const textBottom = () => (text.current ? text.current.offsetTop + text.current.offsetHeight + 8 : 0)
    // the model is 5.9 MB: fetch it only when the section is getting close
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return
        io.disconnect()
        stop = mountChromebook(el, still ? null : p, src, textBottom, () => setFailed(true))
      },
      { rootMargin: '900px 0px' },
    )
    io.observe(el)
    return () => {
      io.disconnect()
      stop()
    }
  }, [p, src, still])

  return (
    <div ref={track} className={still ? undefined : 'h-[190vh]'}>
      <div className={cn('flex h-dvh flex-col items-center overflow-hidden px-6 pt-[clamp(28px,7vh,80px)]', still ? 'relative' : 'sticky top-0')}>
        {/* the canvas fills the pinned screen behind the heading; the Chromebook is framed below it, then grows */}
        <div role="img" aria-label={alt} className="absolute inset-y-0 left-1/2 w-full max-w-[calc(100dvh*1.6)] -translate-x-1/2">
          {failed ? (
            // no WebGL or the model did not load: the screen alone, in a dark bezel
            <img src={src} alt="" width={1600} height={1000} className="absolute bottom-[8%] left-1/2 w-[min(72%,720px)] -translate-x-1/2 rounded-xl border-[10px] border-[#101113] shadow-2xl" />
          ) : (
            <canvas ref={canvas} className="block h-full w-full" />
          )}
        </div>
        {/* soft dark halo: the books float behind this copy */}
        <motion.div ref={text} style={still ? undefined : { opacity: fade, y: rise }} className="halo relative px-[clamp(20px,6vw,90px)] py-5 text-center">
          <span className="mb-3 inline-block text-[12px] font-semibold tracking-[0.18em] text-flame-400 uppercase">{eyebrow}</span>
          <h2 className="font-display text-[clamp(26px,min(4.2vw,5.4vh),48px)] leading-[1.06] font-bold tracking-tight">{title}</h2>
          <p className="mx-auto mt-3 max-w-[460px] text-[clamp(13.5px,1.9vh,16px)] text-blue-100/75">{note}</p>
        </motion.div>
      </div>
    </div>
  )
}
