import { useEffect, useRef, useState } from 'react'
import { LogoMark } from '@/components/brand'
import { cn } from '@/lib/utils'

// The Stage in WrappedScenes: 530×844 units, "xMidYMax slice", horizon at y = 580. The camera is fitted to it.
const [STAGE_W, STAGE_H, HORIZON] = [530, 844, 580]
const FOCAL = 600 // stage units
const EYE = 1.35 // camera height, in model units (the wings span 2.9)
const NEAR = 8.2 // where the plane stops
const FAR = 95
const TOUCH = 15 // distance at touchdown
const SECONDS = 3.6

/** Where the plane is `t` seconds into the landing. The flat and the 3D plane both follow it, so they can swap mid-air. */
function pose(t: number) {
  const p = Math.min(1, t / SECONDS)
  const dist = NEAR + (FAR - NEAR) * (1 - p) ** 2.6
  const alt = 24 * Math.max(0, (dist - TOUCH) / (FAR - TOUCH)) ** 1.15
  return { p, dist, alt, shade: Math.max(0, 1 - alt / 4) }
}

/**
 * The logo's plane comes down out of the dawn, touches the runway and turns a little to the side. The flat logo flies
 * from the first frame; the 3D model takes over if and when it loads, and nothing waits for it.
 * The shadow lies on the runway, not under the plane: it only shows up as the plane gets close to the ground.
 */
export function LandingPlane({ still }: { still: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const flat = useRef<SVGGElement>(null)
  const flatShade = useRef<SVGEllipseElement>(null)
  const [solid, setSolid] = useState(false) // the 3D plane is on screen
  useEffect(() => {
    const t0 = performance.now()
    const drawFlat = (t: number) => {
      const { dist, alt, shade } = pose(t)
      const ground = HORIZON + (FOCAL * EYE) / dist
      const k = (FOCAL * 2.9) / dist / 217 // the 240-unit logo is 217 wide, wheels at y = 222
      flat.current?.setAttribute('transform', `translate(195 ${ground - (FOCAL * alt) / dist}) scale(${k}) translate(-120 -222)`)
      flatShade.current?.setAttribute('transform', `translate(195 ${ground}) scale(${k})`)
      flatShade.current?.setAttribute('opacity', String(0.7 * shade))
    }
    let flatRaf = 0
    const fly = (now: number) => {
      const t = Math.max(0, now - t0) / 1000
      drawFlat(t)
      if (t < SECONDS) flatRaf = requestAnimationFrame(fly)
    }
    if (still) drawFlat(SECONDS)
    else fly(t0)

    let raf = 0
    let alive = true
    let cleanup = () => {}
    const start = async () => {
      if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return // keeps the flat one
      const [THREE, { GLTFLoader }] = await Promise.all([
        import('three'),
        import('three/examples/jsm/loaders/GLTFLoader.js'),
      ])
      const model = (await new GLTFLoader().loadAsync('/models/aviao-leve.glb')).scene
      const canvas = ref.current
      if (!alive || !canvas) return

      const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true })
      renderer.setPixelRatio(Math.min(2, devicePixelRatio))
      renderer.physicallyCorrectLights = true
      renderer.outputEncoding = THREE.sRGBEncoding
      cleanup = () => {
        cancelAnimationFrame(raf)
        renderer.dispose()
      }
      const scene = new THREE.Scene()
      const key = new THREE.DirectionalLight(0xffffff, 3)
      key.position.set(-0.6, 1, 1.4)
      const sun = new THREE.DirectionalLight(0xff8a3d, 3) // the sun is behind the plane
      sun.position.set(1, 0.4, -1.2)
      scene.add(key, sun, new THREE.AmbientLight(0xffffff, 0.9))

      // wheels on y = 0, turning around the middle of the plane
      const box = new THREE.Box3().setFromObject(model)
      const unit = 2.9 / (box.max.x - box.min.x)
      model.scale.multiplyScalar(unit)
      model.position.set(0, -box.min.y * unit, (-(box.min.z + box.max.z) / 2) * unit)
      const plane = new THREE.Group().add(model)
      const prop = model.getObjectByName('helice')

      // The same cartoon look as the site's intro (intro.tsx): three flat tones, navy outline, orange tassel.
      const lin = (hex: string) => new THREE.Color(hex).convertSRGBToLinear()
      const tones = new THREE.DataTexture(new Uint8Array([95, 95, 95, 255, 180, 180, 180, 255, 255, 255, 255, 255]), 3, 1, THREE.RGBAFormat)
      tones.minFilter = tones.magFilter = THREE.NearestFilter
      tones.needsUpdate = true
      const ink: Record<string, string> = { azul: '#1f48c9', motor: '#f4f7fc', vidro: '#bcd2fa', pneu: '#3d5288' } // lighter tyres than the intro's: the runway here is navy
      const outline = new THREE.MeshBasicMaterial({ color: lin('#04102b'), side: THREE.BackSide, toneMapped: false })
      outline.onBeforeCompile = (s) => {
        // pushed out in view space, because the light model's parts each have their own scale
        s.vertexShader = s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  mvPosition.xyz += normalize(normalMatrix * normal) * 0.035;\n  gl_Position = projectionMatrix * mvPosition;')
      }
      const tassel = new Set<object>()
      model.getObjectByName('borla')?.traverse((o) => tassel.add(o))
      const meshes: import('three').Mesh[] = []
      model.traverse((o) => (o as import('three').Mesh).isMesh && meshes.push(o as import('three').Mesh))
      for (const m of meshes) {
        const name = (m.material as import('three').Material).name
        m.material = new THREE.MeshToonMaterial({ color: lin(tassel.has(m) ? '#ff8a3d' : (ink[name] ?? ink.azul)), gradientMap: tones, toneMapped: false })
        // one averaged normal per corner, so the outline does not split open at hard edges
        const { position: at, normal } = m.geometry.attributes
        const corner = (i: number) => `${at.getX(i)},${at.getY(i)},${at.getZ(i)}`
        const sums = new Map<string, import('three').Vector3>()
        const n = new THREE.Vector3()
        for (let i = 0; i < at.count; i++) {
          n.set(normal.getX(i), normal.getY(i), normal.getZ(i)).normalize()
          sums.set(corner(i), (sums.get(corner(i)) ?? new THREE.Vector3()).add(n))
        }
        const smooth = new Float32Array(at.count * 3)
        for (let i = 0; i < at.count; i++) {
          const sum = sums.get(corner(i))!
          if (sum.length() > 0.01) n.copy(sum).normalize()
          else n.set(normal.getX(i), normal.getY(i), normal.getZ(i)).normalize()
          n.toArray(smooth, i * 3)
        }
        const hull = m.geometry.clone()
        hull.setAttribute('normal', new THREE.BufferAttribute(smooth, 3))
        m.add(new THREE.Mesh(hull, outline))
      }

      const shade = document.createElement('canvas')
      shade.width = shade.height = 256
      const c = shade.getContext('2d')!
      c.fillStyle = c.shadowColor = '#020a1c'
      c.shadowBlur = 24
      // seen from above, nose down: body, wings and tailplane in one soft shape, then the wheels, darker where they touch
      c.globalAlpha = 0.6
      c.beginPath()
      c.ellipse(128, 128, 50, 100, 0, 0, Math.PI * 2)
      c.rect(48, 154, 160, 44)
      c.rect(88, 32, 80, 26)
      c.fill()
      c.globalAlpha = 1
      c.shadowBlur = 10
      for (const x of [80, 154]) c.fillRect(x, 166, 22, 22)
      const shape = new THREE.CanvasTexture(shade)
      shape.encoding = THREE.sRGBEncoding
      const shadow = new THREE.Mesh(
        new THREE.PlaneGeometry(3.6, 4.4).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ map: shape, transparent: true, depthWrite: false, toneMapped: false }),
      )
      scene.add(shadow, plane)

      const camera = new THREE.PerspectiveCamera()
      camera.position.y = EYE
      const fit = () => {
        const w = canvas.clientWidth
        const h = canvas.clientHeight
        if (!w || !h) return
        renderer.setSize(w, h, false)
        const s = Math.max(w / STAGE_W, h / STAGE_H)
        const horizon = h - (STAGE_H - HORIZON) * s
        const k = 0.1 / (FOCAL * s) // px to units on the near plane
        camera.projectionMatrix.makePerspective((-w / 2) * k, (w / 2) * k, horizon * k, (horizon - h) * k, 0.1, 200)
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
      }
      const draw = (t: number) => {
        const { p, dist, alt, shade } = pose(t)
        const fly = Math.min(1, alt / 3) // 1 in the air, 0 on the wheels
        const turn = THREE.MathUtils.smoothstep(p, 0.6, 1)
        plane.position.set(0, alt, -dist)
        plane.rotation.set(-0.07 * fly, -0.5 * turn, 0.1 * fly * Math.sin(t * 2.4), 'YXZ')
        shadow.position.set(0, 0.01, -dist)
        shadow.rotation.y = plane.rotation.y
        shadow.scale.setScalar(1 + alt * 0.12)
        shadow.material.opacity = 0.85 * shade
        if (prop) prop.rotation.z = Math.PI / 6 + (still ? 0 : t * 9)
        renderer.render(scene, camera)
      }

      fit()
      const watch = new ResizeObserver(() => {
        fit()
        if (still) draw(SECONDS)
      })
      watch.observe(canvas)
      const dispose = cleanup
      cleanup = () => {
        watch.disconnect()
        dispose()
      }
      canvas.addEventListener('webglcontextlost', () => setSolid(false)) // back to the flat one
      draw(still ? SECONDS : (performance.now() - t0) / 1000)
      setSolid(true)
      if (still) return
      const frame = (now: number) => {
        draw(Math.max(0, now - t0) / 1000)
        raf = requestAnimationFrame(frame)
      }
      raf = requestAnimationFrame(frame)
    }
    start().catch(() => {}) // no WebGL or no network: the flat plane is already there
    return () => {
      alive = false
      cancelAnimationFrame(flatRaf)
      cleanup()
    }
  }, [still])
  const layer = cn('pointer-events-none absolute inset-0 h-full w-full', !still && 'transition-opacity duration-300')
  return (
    <>
      <svg viewBox="-70 0 530 844" preserveAspectRatio="xMidYMax slice" className={cn(layer, solid && 'opacity-0')} aria-hidden="true">
        <ellipse ref={flatShade} rx="96" ry="9" fill="#020a1c" opacity="0" />
        <g ref={flat} color="#2f62e8">
          <circle cx="120" cy="132" r="38" fill="#dbe7ff" />
          <LogoMark size={240} />
        </g>
      </svg>
      <canvas ref={ref} className={cn(layer, !solid && 'opacity-0')} aria-hidden="true" />
    </>
  )
}
