import { lazy, Suspense, useCallback, useState } from 'react';
import { SceneBoundary } from './SceneBoundary';
import { INTRO_SEEN, loadIntro, loadPlane } from './scenes';
import './demo-intro.css';

/** The app is already in use underneath: the sheet only comes once the plane can fly, and never just to go away again. */
const OriginalIntro = lazy(() => Promise.all([loadIntro(), loadPlane()]).then(([scene]) => scene));

/**
 * The demo link opens with the plane intro played over the app, which is already there underneath, so the light
 * sheet dissolves straight into the dashboard (design-site #10). Only on /demo, never under reduced motion; the 3D
 * code is loaded on that path alone. Without WebGL the intro is simply skipped, and so it is for who has just seen
 * the plane on the first page.
 */
function wanted() {
  if (typeof window.matchMedia !== 'function' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  if (window.location.pathname.replace(/\/$/, '') !== '/demo') return false;
  try {
    return !sessionStorage.getItem(INTRO_SEEN);
  } catch {
    return true;
  }
}

export function DemoIntro() {
  const [visible, setVisible] = useState(wanted);
  const leave = useCallback(() => document.documentElement.classList.add('lp-app-enter'), []);
  const done = useCallback(() => {
    setVisible(false);
    // after the pop-in ends
    window.setTimeout(() => document.documentElement.classList.remove('lp-app-enter'), 600);
  }, []);
  const skip = useCallback(() => setVisible(false), []);

  if (!visible) return null;
  return (
    <div className="lp-demo-intro">
      <SceneBoundary onError={skip}>
        <Suspense fallback={null}>
          <OriginalIntro light onLeave={leave} onDone={done} onError={skip} />
        </Suspense>
      </SceneBoundary>
    </div>
  );
}
