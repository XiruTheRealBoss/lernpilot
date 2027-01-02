import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { SceneBoundary } from './SceneBoundary';
import { LogoMark } from './Brand';
import { INTRO_SEEN, lightweight, loadIntro, useIntroDeadline } from './scenes';
import { t } from '../i18n';

const OriginalIntro = lazy(loadIntro);

type Stage = 'fly' | 'name' | 'out';
const FLIGHT_MS = 3200;
const NAME_MS = 1695;
const EXIT_MS = 1000;

function introEnabled() {
  if (typeof window.matchMedia !== 'function' || window.matchMedia('(prefers-reduced-motion: reduce)').matches || window.location.hash || lightweight()) return false;
  try {
    return !sessionStorage.getItem(INTRO_SEEN);
  } catch {
    return false;
  }
}

export function LandingIntro() {
  const still = useReducedMotion();
  const [visible, setVisible] = useState(introEnabled);
  const [failed, setFailed] = useState(false);
  const finish = useCallback(() => setVisible(false), []);
  const fallback = useCallback(() => setFailed(true), []);
  const onReady = useIntroDeadline(visible && !failed && !still, finish);

  useEffect(() => {
    if (!visible) return;
    try {
      sessionStorage.setItem(INTRO_SEEN, '1');
    } catch {
      // The animation can still finish if storage is disabled.
    }
  }, [visible]);

  if (!visible || still) return null;
  if (failed) return <FallbackIntro onDone={finish} />;
  return (
    <SceneBoundary onError={fallback}>
      <Suspense fallback={
        <div className="lp-landing-intro" data-lp-scene="intro" data-lp-renderer="loading">
          <button type="button" className="lp-landing-intro-skip" onClick={finish}>{t('Pular introdução')}</button>
        </div>
      }>
        <OriginalIntro onReady={onReady} onDone={finish} onError={fallback} />
      </Suspense>
    </SceneBoundary>
  );
}

function FallbackIntro({ onDone }: { onDone: () => void }) {
  const [stage, setStage] = useState<Stage>('fly');

  useEffect(() => {
    const duration = stage === 'fly' ? FLIGHT_MS : stage === 'name' ? NAME_MS : EXIT_MS;
    const timer = window.setTimeout(() => {
      if (stage === 'out') onDone();
      else setStage(stage === 'fly' ? 'name' : 'out');
    }, duration);
    function skipOnKey(event: KeyboardEvent) { if (event.key === 'Escape') setStage('out'); }
    window.addEventListener('keydown', skipOnKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', skipOnKey);
    };
  }, [stage, onDone]);

  return (
    <div className="lp-landing-intro" data-stage={stage} data-lp-scene="intro" data-lp-renderer="fallback">
      <svg className="lp-landing-intro-lines" viewBox="0 0 1440 900" preserveAspectRatio="none" fill="none" stroke="currentColor" aria-hidden="true">
        <path d="M-60 760 C 380 420, 900 330, 1500 470" strokeWidth="2" opacity=".7" />
        <path d="M-40 120 C 420 380, 1000 460, 1500 160" strokeWidth="1.2" opacity=".35" />
        <path d="M1500 820 C 1100 560, 600 520, -60 300" strokeWidth=".9" opacity=".25" />
      </svg>
      {stage === 'fly' && (
        <svg className="lp-landing-intro-trail" viewBox="0 0 480 100" fill="none" stroke="currentColor" aria-hidden="true">
          <path d="M0 78 C145 0 310 2 476 56" pathLength="1" strokeWidth="4" strokeLinecap="round" />
        </svg>
      )}
      <div className="lp-landing-intro-logo" aria-hidden="true">
        <span className="lp-landing-intro-plane"><LogoMark /></span>
        <span className="lp-landing-intro-name">lernpilot</span>
      </div>
      {stage !== 'out' && <button type="button" className="lp-landing-intro-skip" onClick={() => setStage('out')}>{t('Pular introdução')}</button>}
    </div>
  );
}
