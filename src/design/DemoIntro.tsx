import { lazy, Suspense, useCallback, useState } from 'react';
import { SceneBoundary } from './SceneBoundary';
import './demo-intro.css';

const OriginalIntro = lazy(() => import('./three/OriginalIntro'));

/**
 * The demo link opens with the plane intro played over the app, which is already there underneath, so the light
 * sheet dissolves straight into the dashboard (design-site #10). Only on /demo, never under reduced motion; the 3D
 * code is loaded on that path alone. Without WebGL the intro is simply skipped.
 */
function wanted() {
  if (typeof window.matchMedia !== 'function' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  return window.location.pathname.replace(/\/$/, '') === '/demo';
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
