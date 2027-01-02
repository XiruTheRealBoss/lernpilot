/** The plane flies once per visit, on the first page or on the demo, whichever comes first. */
export const INTRO_SEEN = 'lernpilot:landing-intro';

interface Device extends Navigator { connection?: { saveData?: boolean; effectiveType?: string }; deviceMemory?: number }

/**
 * Books and computer on the first page weigh more than all the rest of it. Their drawn versions stand in where that hurts: the browser saves
 * data, the connection is slow or the phone has little memory. Browsers that do not tell (Safari, Firefox) get the 3D scenes.
 * The plane is not meant here: it always flies.
 */
export function lightweight({ connection, deviceMemory }: Device = navigator) {
  return Boolean(connection?.saveData || connection?.effectiveType && connection.effectiveType !== '4g' || deviceMemory && deviceMemory <= 2);
}

/** Both at once, so that the model does not wait for the code. */
let plane: Promise<ArrayBuffer> | undefined;
export const loadPlane = () => plane ??= fetch('/design-models/airplane.glb').then(response => {
  if (!response.ok) throw new Error('Could not load the local 3D model');
  return response.arrayBuffer();
});
export const loadIntro = () => {
  loadPlane().catch(() => undefined); // the scene reports it
  return import('./three/OriginalIntro');
};
