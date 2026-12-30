import { useEffect, useRef } from 'react'

// The Stage in WrappedScenes: 530×844 units, "xMidYMax slice", horizon at y = 580. The camera is fitted to it.
const [STAGE_W, STAGE_H, HORIZON] = [530, 844, 580]
const FOCAL = 600 // stage units
const EYE = 1.35 // camera height, in model units (the wings span 2.9)
const NEAR = 8.2 // where the plane stops
const FAR = 95
const TOUCH = 15 // distance at touchdown
const SECONDS = 3.6

/**
 * The logo's plane in 3D: comes down out of the dawn, touches the runway and turns a little to the side.
 * The shadow lies on the runway, not under the plane: it only shows up as the plane gets close to the ground.
 */
export function LandingPlane({ still, onFail }: { still: boolean; onFail: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let raf = 0
    let alive = true
    let cleanup = () => {}
    const start = async () => {
      const [THREE, { GLTFLoader }, { RoomEnvironment }] = await Promise.all([
        import('three'),
        import('three/examples/jsm/loaders/GLTFLoader.js'),
        import('three/examples/jsm/environments/RoomEnvironment.js'),
      ])
      const model = (await new GLTFLoader().loadAsync('/models/aviao-preview.glb')).scene
      const canvas = ref.current
      if (!alive || !canvas) return

      const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true })
      renderer.setPixelRatio(Math.min(2, devicePixelRatio))
      renderer.physicallyCorrectLights = true
      renderer.outputEncoding = THREE.sRGBEncoding
      renderer.toneMapping = THREE.ACESFilmicToneMapping
      const pmrem = new THREE.PMREMGenerator(renderer)
      cleanup = () => {
        cancelAnimationFrame(raf)
        pmrem.dispose()
        renderer.dispose()
      }
      const scene = new THREE.Scene()
      scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
      const key = new THREE.DirectionalLight(0xffffff, 2.4)
      key.position.set(-3, 4, 5)
      const sun = new THREE.DirectionalLight(0xff8a3d, 7) // the sun is behind the plane
      sun.position.set(2.5, 2, -5)
      scene.add(key, sun)

      // wheels on y = 0, turning around the middle of the plane
      const box = new THREE.Box3().setFromObject(model)
      const unit = 2.9 / (box.max.x - box.min.x)
      model.scale.multiplyScalar(unit)
      model.position.set(0, -box.min.y * unit, (-(box.min.z + box.max.z) / 2) * unit)
      const plane = new THREE.Group().add(model)
      const prop = model.getObjectByName('helice')

      const shade = document.createElement('canvas')
      shade.width = shade.height = 256
      const c = shade.getContext('2d')!
      c.fillStyle = c.shadowColor = '#020a1c'
      c.shadowBlur = 16
      for (const [x, y, w, h] of [[108, 34, 40, 188], [26, 138, 204, 42], [84, 42, 88, 24]]) c.fillRect(x, y, w, h) // seen from above, nose down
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
        const p = Math.min(1, t / SECONDS)
        const dist = NEAR + (FAR - NEAR) * (1 - p) ** 2.6
        const alt = 24 * Math.max(0, (dist - TOUCH) / (FAR - TOUCH)) ** 1.15
        const fly = Math.min(1, alt / 3) // 1 in the air, 0 on the wheels
        const turn = THREE.MathUtils.smoothstep(p, 0.6, 1)
        plane.position.set(0, alt, -dist)
        plane.rotation.set(-0.07 * fly, -0.5 * turn, 0.1 * fly * Math.sin(t * 2.4), 'YXZ')
        shadow.position.set(0, 0.01, -dist)
        shadow.rotation.y = plane.rotation.y
        shadow.scale.setScalar(1 + alt * 0.12)
        shadow.material.opacity = 0.85 * Math.max(0, 1 - alt / 4)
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
      if (still) return draw(SECONDS)
      const t0 = performance.now()
      const frame = (now: number) => {
        draw(Math.max(0, now - t0) / 1000)
        raf = requestAnimationFrame(frame)
      }
      raf = requestAnimationFrame(frame)
    }
    start().catch(() => alive && onFail()) // no WebGL or no network: the flat logo takes its place
    return () => {
      alive = false
      cleanup()
    }
  }, [still, onFail])
  return <canvas ref={ref} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true" />
}
