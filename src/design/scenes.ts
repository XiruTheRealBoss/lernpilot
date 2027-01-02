import { useCallback, useEffect, useRef } from 'react';

/** The plane flies once per visit, on the first page or on the demo, whichever comes first. */
export const INTRO_SEEN = 'lernpilot:landing-intro';
/** Longer than this nobody looks at an empty sheet: the page is ready underneath. */
export const INTRO_WAIT_MS = 2000;

interface Device extends Navigator { connection?: { saveData?: boolean; effectiveType?: string }; deviceMemory?: number }

/**
 * The 3D scenes weigh more than all the rest of the page together. They are left out where that hurts: the browser saves data, the connection
 * is slow or the phone has little memory. Browsers that do not tell (Safari, Firefox) get them, and INTRO_WAIT_MS still holds.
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

/** Calls `onLate` unless the returned function is called in time. */
export function useIntroDeadline(active: boolean, onLate: () => void) {
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const onReady = useCallback(() => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!active) return;
    timer.current = setTimeout(onLate, INTRO_WAIT_MS);
    return onReady;
  }, [active, onLate, onReady]);
  return onReady;
}
