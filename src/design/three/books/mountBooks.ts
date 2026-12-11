import * as THREE from 'three';
import { createAtmosphere } from './atmosphere';
import { BOOKS, BOOK_SLOTS, drawCover, drawSpine } from './bookDesign';

const X_STOPS = [[0, 0], [0.32, -3.1], [0.64, 3.2], [1, 0]];
const Y_STOPS = [[0, -2.45], [0.32, 0.55], [0.64, 0.45], [1, 0.15]];
const SCALE_STOPS = [[0, 1], [0.32, 1], [0.64, 0.92], [1, 1.12]];
const ORBIT_AXIS = new THREE.Vector3(-Math.sin(0.37), Math.cos(0.37), 0);

type Disposable = { dispose: () => void };
const clamp = THREE.MathUtils.clamp;

function sample(stops: number[][], progress: number) {
  for (let i = 1; i < stops.length; i++) {
    const [nextProgress, nextValue] = stops[i];
    if (progress <= nextProgress) {
      const [previousProgress, previousValue] = stops[i - 1];
      const t = (progress - previousProgress) / (nextProgress - previousProgress);
      return THREE.MathUtils.lerp(previousValue, nextValue, t * t * (3 - 2 * t));
    }
  }
  return stops[stops.length - 1][1];
}

function createBooks(renderer: THREE.WebGLRenderer, resources: Disposable[]) {
  const cluster = new THREE.Group();
  cluster.scale.setScalar(0.78);
  const paper = new THREE.MeshStandardMaterial({ color: '#efe6d3', roughness: 0.95, metalness: 0 });
  const board = 0.022;
  const coverGeometry = new THREE.BoxGeometry(1, 1.4, board);
  const leafGeometry = new THREE.BoxGeometry(0.94, 1.33, 0.012);
  const hingeGeometry = new THREE.BoxGeometry(0.05, 1.4, 0.12);
  resources.push(paper, coverGeometry, leafGeometry, hingeGeometry);

  const uploads: THREE.Texture[] = [];
  const texture = (canvas: HTMLCanvasElement) => {
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = renderer.capabilities.getMaxAnisotropy();
    resources.push(map);
    uploads.push(map);
    return map;
  };

  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const books = BOOKS.map((book, index) => {
    const material = (map: THREE.Texture | null = null) => {
      const entry = new THREE.MeshStandardMaterial({ color: map ? '#ffffff' : book.color, map, roughness: 0.66, metalness: 0 });
      resources.push(entry);
      return entry;
    };
    const plain = material();
    const artwork = material(texture(drawCover(book, index)));
    const front = [plain, plain, plain, plain, artwork, plain];
    const back = [plain, plain, plain, plain, plain, artwork];
    const twirl = new THREE.Group();
    const part = (geometry: THREE.BufferGeometry, surface: THREE.Material | THREE.Material[], x: number, z: number, parent: THREE.Object3D = twirl) => {
      const mesh = new THREE.Mesh(geometry, surface);
      mesh.position.set(x, 0, z);
      mesh.frustumCulled = false;
      parent.add(mesh);
    };

    if (book.open) {
      const leaf = (angle: number, geometry: THREE.BufferGeometry, surface: THREE.Material | THREE.Material[], x: number) => {
        const pivot = new THREE.Group();
        pivot.position.x = -0.45;
        pivot.rotation.y = angle;
        twirl.add(pivot);
        part(geometry, surface, x, 0, pivot);
      };
      leaf(-0.6, coverGeometry, front, 0.5);
      leaf(0.6, coverGeometry, back, 0.5);
      for (let k = 0; k < 9; k++) leaf(-0.5 + k * 0.125, leafGeometry, paper, 0.47);
      part(hingeGeometry, plain, -0.46, 0);
    } else {
      const pages = new THREE.BoxGeometry(0.93, 1.32, book.thick - 2 * board);
      const spine = new THREE.BoxGeometry(0.03, 1.4, book.thick + 0.01);
      resources.push(pages, spine);
      part(pages, paper, 0.005, 0);
      part(coverGeometry, front, 0, (book.thick - board) / 2);
      part(coverGeometry, back, 0, -(book.thick - board) / 2);
      part(spine, [plain, material(texture(drawSpine(book))), plain, plain, plain, plain], -0.515, 0);
    }

    const outer = new THREE.Group();
    outer.scale.setScalar(book.scale);
    outer.add(twirl);
    cluster.add(outer);
    const rotation = [(random() - 0.5) * 0.7, (random() - 0.5) * 1.1, (random() - 0.5) * 0.9];
    const frequencies = Array.from({ length: 3 }, () => 0.35 + random() * 0.45);
    const phases = Array.from({ length: 3 }, () => random() * 6.28);
    // Match the pinned random stream, including the two draws left by the disabled dash animation.
    random();
    random();
    return { outer, twirl, rotation, frequencies, phases, direction: index % 2 ? -1 : 1 };
  });

  return { books, cluster, uploads };
}

export function mountBooks(canvas: HTMLCanvasElement, onReady: () => void, onError: () => void) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.debug.onShaderError = () => { throw new Error('The book scene shaders could not load.'); };
  const resources: Disposable[] = [renderer];
  let animation = 0;
  let disposed = false;
  const cleanup = () => {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(animation);
    window.removeEventListener('resize', resize);
    document.removeEventListener('visibilitychange', visibility);
    canvas.removeEventListener('webglcontextlost', fail);
    for (const resource of resources.reverse()) resource.dispose();
    delete canvas.dataset.ready;
  };
  const fail = () => {
    cleanup();
    onError();
  };

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200);
  camera.position.set(0, 0, 8);
  const sun = new THREE.DirectionalLight(0xffffff, 0.7);
  sun.position.set(-4, 6, 7);
  scene.add(new THREE.AmbientLight(0xffffff, 0.8), sun);
  const sky = new THREE.Scene();
  const screen = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);
  const world = new THREE.Group();
  scene.add(world);

  let last = 0;
  let progress = 0;
  let elapsed = 0;
  let slow = 0;
  let downgrades = 0;
  let pixelRatio = Math.min(window.devicePixelRatio, 1.75);
  let x = 0;
  let y = -2.45;
  let scale = 1;
  let rise = -1;
  const position = new THREE.Vector3();
  const resolution = new THREE.Vector2();
  let draw: (time: number) => void;

  function resize() {
    const width = window.innerWidth;
    const height = Math.max(1, window.innerHeight);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
    renderer.getDrawingBufferSize(resolution);
  }

  function visibility() {
    cancelAnimationFrame(animation);
    last = 0;
    if (!document.hidden && !disposed) animation = requestAnimationFrame(frame);
  }

  function frame(timestamp: number) {
    if (disposed || document.hidden) return;

    try {
      draw(timestamp / 1000);
      if (!disposed) animation = requestAnimationFrame(frame);
    } catch {
      fail();
    }
  }

  try {
    const { books, cluster, uploads } = createBooks(renderer, resources);
    const atmosphere = createAtmosphere(sky, scene, world, resolution, resources);
    world.add(cluster);
    renderer.autoClear = false;

    draw = (now) => {
      const raw = last ? now - last : 0;
      const dt = Math.min(0.05, raw);
      last = now;
      elapsed += dt;
      if (rise >= 0) slow = raw > 0.05 ? slow + 1 : 0;
      if (slow > 20 && downgrades < 2) {
        slow = 0;
        downgrades++;
        pixelRatio = Math.max(0.5, pixelRatio * 0.6);
        resize();
      }

      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      const target = clamp(maxScroll > 0 ? window.scrollY / maxScroll : 0, 0, 1);
      progress += (target - progress) * Math.min(1, dt * 4.5);
      const follow = Math.min(1, dt * 3.2);
      x += (sample(X_STOPS, progress) * clamp(window.innerWidth / 1200, 0.5, 1) - x) * follow;
      y += (sample(Y_STOPS, progress) - y) * follow;
      scale += (sample(SCALE_STOPS, progress) - scale) * follow;
      if (rise >= 0) rise = Math.min(1, rise + dt / 1.9);
      world.position.set(x, y - 6.5 * Math.pow(1 - Math.max(0, rise), 3), 0);
      world.scale.setScalar(scale);

      const orbit = elapsed * 0.03 * 1.5 + progress * Math.PI * 0.7;
      books.forEach(({ outer, twirl, rotation, frequencies, phases, direction }, index) => {
        const [slotX, slotY, slotZ] = BOOK_SLOTS[index];
        position.set(slotX, slotY, slotZ).applyAxisAngle(ORBIT_AXIS, orbit);
        outer.position.set(
          position.x + 0.06 * Math.sin(now * frequencies[0] * 0.7 + phases[0]),
          position.y + 0.06 * Math.sin(now * frequencies[1] * 0.7 + phases[1]),
          position.z + 0.06 * Math.sin(now * frequencies[2] * 0.7 + phases[2]),
        );
        outer.rotation.set(
          rotation[0] + 0.12 * Math.sin(now * frequencies[1] * 0.6 + phases[2]),
          rotation[1] + 0.2 * Math.sin(now * frequencies[2] * 0.6 + phases[0]),
          rotation[2] + 0.08 * Math.sin(now * frequencies[0] * 0.6 + phases[1]),
        );
        twirl.rotation.y = Math.PI * progress * direction;
      });

      const upload = uploads.shift();
      if (upload) renderer.initTexture(upload);
      if (rise < 0) cluster.visible = uploads.length === 0;
      atmosphere.value = elapsed;
      renderer.clear();
      renderer.render(sky, screen);
      renderer.render(scene, camera);
      if (rise < 0 && uploads.length === 0) {
        rise = 0;
        canvas.dataset.ready = 'true';
        onReady();
      }
    };

    resize();
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', visibility);
    canvas.addEventListener('webglcontextlost', fail);
    visibility();
    return cleanup;
  } catch (error) {
    cleanup();
    throw error;
  }
}
