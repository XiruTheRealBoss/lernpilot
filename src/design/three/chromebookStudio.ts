import * as THREE from 'three'

const STUDIO_MAP = '/design-models/chromebook-studio.rgb16.bin'
const FACE_SIZE = 256
const LEVELS = 6

/** The six half-float mip levels are the output of the original procedural studio. */
export async function loadStudioReflection(signal: AbortSignal) {
  const response = await fetch(STUDIO_MAP, { signal })
  if (!response.ok || !response.body) throw new Error('Chromebook reflection could not load')
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'))
  const rgb = new Uint8Array(await new Response(stream).arrayBuffer())
  if (rgb.byteLength !== 3144960) throw new Error('Invalid Chromebook reflection size')
  signal.throwIfAborted()

  const faces = Array.from({ length: 6 }, () => ({ width: FACE_SIZE, height: FACE_SIZE, mipmaps: [] as {
    width: number; height: number; data: Uint16Array
  }[] }))
  // The asset stores modular deltas of the original half-float words,
  // grouped into low/high byte planes so gzip preserves every texel in fewer bytes.
  const planeLength = rgb.length / 2
  let offset = 0
  for (let level = 0; level < LEVELS; level++) {
    const size = FACE_SIZE >> level
    for (let index = 0; index < 6; index++) {
      const rgba = new Uint16Array(size * size * 4)
      const previous = new Uint16Array(3)
      for (let y = 0; y < size; y++) {
        if (y > 0) {
          const rowStart = (y * size - 1) * 4
          for (let channel = 0; channel < 3; channel++) previous[channel] = rgba[rowStart + channel]
        }
        for (let x = 0; x < size; x++) {
          // Three mirrors sampling of uploaded cube textures along X. Reflect
          // the texels and swap the X faces to match the original render target.
          const pixel = (y * size + size - 1 - x) * 4
          for (let channel = 0; channel < 3; channel++) {
            const delta = rgb[offset] | (rgb[planeLength + offset] << 8)
            const value = (previous[channel] + delta) & 0xffff
            rgba[pixel + channel] = previous[channel] = value
            offset++
          }
          rgba[pixel + 3] = 0x3c00
        }
      }
      faces[index < 2 ? 1 - index : index].mipmaps.push({ width: size, height: size, data: rgba })
    }
    // Let the browser process input while expanding the face data.
    await new Promise(requestAnimationFrame)
    signal.throwIfAborted()
  }

  // This Three.js texture form supplies each face with its exact mip chain.
  // RGBAFormat uploads normal half floats, without hardware block compression.
  const texture: THREE.Texture = new THREE.CompressedCubeTexture(faces, undefined, THREE.HalfFloatType)
  texture.format = THREE.RGBAFormat
  texture.colorSpace = THREE.LinearSRGBColorSpace
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.isPMREMTexture = true
  texture.needsUpdate = true
  return texture
}

export function generateStudioReflection(renderer: THREE.WebGLRenderer) {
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
  const generator = new THREE.PMREMGenerator(renderer)
  try {
    return generator.fromScene(studio, 0.02)
  } finally {
    generator.dispose()
    studio.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose()
        object.material.dispose()
      }
    })
  }
}
