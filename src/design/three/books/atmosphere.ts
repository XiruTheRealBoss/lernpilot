import * as THREE from 'three';

type Disposable = { dispose: () => void };

// Local, procedural replacement for the reference's Ascend-derived backdrop.
// No images, shaders or texture files are fetched from that provider.
export function createAtmosphere(
  sky: THREE.Scene,
  scene: THREE.Scene,
  world: THREE.Group,
  resolution: THREE.Vector2,
  resources: Disposable[],
) {
  const time = { value: 0 };
  const skyGeometry = new THREE.PlaneGeometry(2, 2);
  const skyMaterial = new THREE.ShaderMaterial({
    uniforms: { time },
    depthTest: false,
    depthWrite: false,
    vertexShader: `
      varying vec2 uvOnScreen;
      void main() {
        uvOnScreen = uv * 2.0 - 1.0;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }`,
    fragmentShader: `
      uniform float time;
      varying vec2 uvOnScreen;
      void main() {
        vec2 p = uvOnScreen;
        float vignette = 1.0 - 0.28 * length(p);
        vec3 color = vec3(0.008, 0.039, 0.110) * vignette;
        float edge = smoothstep(0.2, 0.95, abs(p.y));
        float blue = 0.5 + 0.5 * sin(3.4 * p.x + 2.8 * p.y + 0.6 * time);
        float orange = 0.5 + 0.5 * sin(4.1 * p.x - 2.6 * p.y - 0.8 * time);
        color += edge * (vec3(0.031, 0.067, 0.18) * blue * blue
          + vec3(0.09, 0.026, 0.008) * orange * orange * (1.0 - blue));
        gl_FragColor = vec4(color, 1.0);
      }`,
  });
  const backdrop = new THREE.Mesh(skyGeometry, skyMaterial);
  backdrop.frustumCulled = false;
  sky.add(backdrop);

  const haloGeometry = new THREE.PlaneGeometry(2, 2);
  const haloMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 planeUv;
      void main() {
        planeUv = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec2 planeUv;
      void main() {
        float halo = pow(max(0.0, 1.0 - length(planeUv)), 2.2);
        gl_FragColor = vec4(vec3(0.18, 0.42, 1.0), 0.24 * halo);
      }`,
  });
  const halo = new THREE.Mesh(haloGeometry, haloMaterial);
  halo.scale.setScalar(1.95 * 2.3);
  world.add(halo);

  let seed = 23;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const kind of ['stars', 'motes']) {
    const stars = kind === 'stars';
    const count = stars ? 1400 : 320;
    const coordinates = new Float32Array(count * 3);
    const phase = new Float32Array(count);
    const radius = stars ? 90 : 4.8;
    for (let i = 0; i < count; i++) {
      const azimuth = Math.PI * 2 * random();
      const height = random() * 2 - 1;
      const width = Math.sqrt(1 - height * height);
      const distance = stars ? radius : radius * Math.cbrt(random());
      coordinates[i * 3] = Math.cos(azimuth) * width * distance;
      coordinates[i * 3 + 1] = height * distance;
      coordinates[i * 3 + 2] = Math.sin(azimuth) * width * distance;
      phase[i] = random() * Math.PI * 2;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(coordinates, 3));
    geometry.setAttribute('phase', new THREE.BufferAttribute(phase, 1));
    const material = new THREE.ShaderMaterial({
      uniforms: {
        time,
        resolution: { value: resolution },
        motion: { value: stars ? 0 : 0.33 },
        baseSize: { value: stars ? 1.6 : 2.8 },
        tint: { value: stars ? new THREE.Vector3(0.89, 0.93, 1) : new THREE.Vector3(0.66, 0.78, 1) },
      },
      transparent: true,
      depthTest: stars,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        uniform float time, motion, baseSize;
        uniform vec2 resolution;
        attribute float phase;
        varying float light;
        void main() {
          vec3 drift = motion * vec3(sin(time * 0.8 + phase), cos(time * 0.6 + phase), sin(time * 0.4 + phase));
          vec4 point = modelViewMatrix * vec4(position + drift, 1.0);
          light = 0.35 + 0.35 * (0.5 + 0.5 * sin(time * 1.2 + phase));
          gl_PointSize = max(1.0, baseSize * resolution.y / 900.0);
          gl_Position = projectionMatrix * point;
        }`,
      fragmentShader: `
        uniform vec3 tint;
        varying float light;
        void main() {
          float disc = 1.0 - smoothstep(0.05, 0.5, length(gl_PointCoord - 0.5));
          gl_FragColor = vec4(tint, disc * light * 0.55);
        }`,
    });
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    scene.add(points);
    resources.push(geometry, material);
  }
  resources.push(skyGeometry, skyMaterial, haloGeometry, haloMaterial);
  return time;
}
