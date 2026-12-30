import { useEffect, useRef } from 'react'

/**
 * Temporary preview, only with ?aviao in the URL: the logo's plane (Documents/lernpilot-aviao) flying across the hero,
 * propeller turning. Not part of the site yet; delete this file and its two lines in
 * Landing.tsx to drop it (the .glb stays: the Wrapped lands it, landing-plane.tsx).
 */
export function PlanePreview() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let raf = 0
    let alive = true
    let cleanup = () => {}
    void (async () => {
      const THREE = await import('three')
      const [{ GLTFLoader }, { RoomEnvironment }] = await Promise.all([
        import('three/examples/jsm/loaders/GLTFLoader.js'),
        import('three/examples/jsm/environments/RoomEnvironment.js'),
      ])
      const canvas = ref.current
      if (!alive || !canvas) return
      const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true })
      renderer.setPixelRatio(Math.min(2, devicePixelRatio))
      renderer.physicallyCorrectLights = true
      renderer.outputEncoding = THREE.sRGBEncoding
      renderer.toneMapping = THREE.ACESFilmicToneMapping
      const scene = new THREE.Scene()
      const pmrem = new THREE.PMREMGenerator(renderer)
      scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
      const key = new THREE.DirectionalLight(0xffffff, 2.2)
      key.position.set(-1, 1.4, 1.2)
      const rim = new THREE.DirectionalLight(0xff8a3d, 2.4) // the site's orange, from behind
      rim.position.set(1.2, 0.6, -1.4)
      scene.add(key, rim)
      const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 10)
      camera.position.set(0, 0, 2.6)

      const plane = (await new GLTFLoader().loadAsync('/models/aviao-preview.glb')).scene
      if (!alive) return renderer.dispose()
      const prop = plane.getObjectByName('helice')
      scene.add(plane)

      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
      const start = performance.now()
      const frame = (now: number) => {
        const w = canvas.clientWidth
        const h = canvas.clientHeight
        if (canvas.width !== Math.round(w * renderer.getPixelRatio())) {
          renderer.setSize(w, h, false)
          camera.aspect = w / h
          camera.updateProjectionMatrix()
        }
        const t = (now - start) / 1000
        const half = Math.tan((15 * Math.PI) / 180) * 2.6 * camera.aspect // half the visible width at the plane's depth
        const along = reduced ? 0.72 : (t / 14) % 1 // crosses the hero every 14 s, left to right
        plane.position.set(-half - 0.3 + along * (2 * half + 0.6), 0.42 + 0.03 * Math.sin(t * 1.3), 0)
        plane.rotation.set(-0.08 + 0.04 * Math.sin(t * 0.9), Math.PI / 2 - 0.5, -0.12 + 0.06 * Math.sin(t * 0.7), 'YXZ')
        if (prop) prop.rotation.z = Math.PI / 6 + (reduced ? 0 : t * 40)
        renderer.render(scene, camera)
        if (!reduced) raf = requestAnimationFrame(frame)
      }
      raf = requestAnimationFrame(frame)
      cleanup = () => {
        cancelAnimationFrame(raf)
        pmrem.dispose()
        renderer.dispose()
      }
    })()
    return () => {
      alive = false
      cleanup()
    }
  }, [])
  return <canvas ref={ref} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true" />
}
